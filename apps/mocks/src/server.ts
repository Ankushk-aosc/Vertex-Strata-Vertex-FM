/**
 * Mock external providers (VX-062; docs/10-integrations/MOCK_INTEGRATIONS.md, ADR-012). Synthetic data only; the real
 * protocols are UNKNOWN, so these mocks define the POC contracts. Port 4010 (main.ts).
 *
 *   /payments     checkout sessions, hosted Pay/Decline page, HMAC-signed webhooks (success, decline, duplicate,
 *                 delayed, amount mismatch)
 *   /bank         statements (CSV / camt.053) from pay-ins + noise; payables
 *   /collections  referrals that auto-progress sent → acknowledged → in_progress → settled
 *   /resident-app request form that calls the Vertex inbound API with client credentials; webhook receiver timeline
 *   /sms          stores messages (configurable failure rate)
 *   /llm          scripted Messages-API responses for CI
 *   /_admin       scenario overview
 */
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { type PayIn, crnsFor, generateStatement, seedPayIns, toCamt053, toCsv } from './bank';
import { sign, verify } from './signing';

export const MOCK_PROVIDERS = ['bank', 'payments', 'collections', 'resident-app', 'sms', 'llm'] as const;

export interface MockOptions {
  /** Where payment/collections webhooks go (Vertex: /api/v1/integrations/{kind}/mock/webhook). */
  vertexBaseUrl?: string;
  paymentsSecret?: string;
  collectionsSecret?: string;
  /** Secret Vertex uses to sign its outbound webhooks to the resident-app subscriber. */
  residentWebhookSecret?: string;
  /** OAuth2 client credentials the resident app uses against Vertex (Keycloak token endpoint). */
  residentClient?: { tokenUrl: string; clientId: string; clientSecret: string };
  collectionsStepSeconds?: number;
  smsFailureRate?: number;
  fetch?: typeof fetch;
  now?: () => Date;
  random?: () => number;
  logger?: boolean;
}

interface Session {
  id: string;
  amountCents: number;
  currency: string;
  reference: string;
  metadata: Record<string, unknown>;
  successUrl?: string;
  cancelUrl?: string;
  status: 'open' | 'succeeded' | 'failed';
  scenario: string;
  paymentId?: string;
}

const html = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}button{padding:.5rem 1rem;margin-right:.5rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.25rem .5rem}</style></head><body>${body}</body></html>`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function buildServer(opts: MockOptions = {}): FastifyInstance & { state: ReturnType<typeof createState> } {
  const app = Fastify({ logger: opts.logger === false ? false : { level: process.env.LOG_LEVEL ?? 'info' } }) as unknown as FastifyInstance & { state: ReturnType<typeof createState> };
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? (() => new Date());
  const random = opts.random ?? Math.random;
  const base = (opts.vertexBaseUrl ?? process.env.VERTEX_BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
  const paymentsSecret = opts.paymentsSecret ?? process.env.MOCK_PAYMENTS_WEBHOOK_SECRET ?? 'dev-only-mock-payments-secret';
  const collectionsSecret = opts.collectionsSecret ?? process.env.MOCK_COLLECTIONS_WEBHOOK_SECRET ?? 'dev-only-mock-collections-secret';
  const residentSecret = opts.residentWebhookSecret ?? process.env.MOCK_RESIDENT_WEBHOOK_SECRET ?? 'dev-only-mock-resident-secret';
  const state = createState();
  app.decorate('state', state);
  // Keep the raw JSON text: webhook signatures are computed over the exact bytes received.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as unknown as { rawBody: string }).rawBody = String(body);
    try {
      done(null, body ? JSON.parse(String(body)) : {});
    } catch (e) {
      done(e as Error, undefined);
    }
  });
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));

  /** Sends a signed provider webhook; returns the HTTP status (0 when unreachable). */
  async function deliver(kind: 'payments' | 'collections', secret: string, event: Record<string, unknown>) {
    const body = JSON.stringify(event);
    const ts = Math.floor(now().getTime() / 1000);
    state.webhooks.push({ kind, event, at: now().toISOString() });
    try {
      const res = await doFetch(`${base}/integrations/${kind}/mock/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature-timestamp': String(ts), 'x-signature': sign(secret, ts, body) }, body });
      return res.status;
    } catch {
      return 0;
    }
  }

  app.get('/health', async () => ({ status: 'ok', service: 'vertex-mocks', providers: MOCK_PROVIDERS }));

  // ------------------------------------------------------------------ payments (INT-02)
  app.post('/payments/checkout-sessions', async (req, reply) => {
    const b = (req.body ?? {}) as Partial<Session> & { scenario?: string };
    if (!Number.isSafeInteger(b.amountCents) || (b.amountCents ?? 0) <= 0 || !b.reference) return reply.code(422).send({ error: 'amountCents (positive integer) and reference are required' });
    const s: Session = { id: `cs_${randomUUID().replace(/-/g, '').slice(0, 20)}`, amountCents: b.amountCents!, currency: b.currency ?? 'AUD', reference: b.reference, metadata: b.metadata ?? {}, successUrl: b.successUrl, cancelUrl: b.cancelUrl, status: 'open', scenario: b.scenario ?? 'normal' };
    state.sessions.set(s.id, s);
    return reply.code(201).send({ id: s.id, url: `/payments/checkout/${s.id}`, status: s.status });
  });

  app.get('/payments/checkout/:id', async (req, reply) => {
    const s = state.sessions.get((req.params as { id: string }).id);
    if (!s) return reply.code(404).send({ error: 'not found' });
    return reply.type('text/html').send(
      html('Mock payment', `<h1>Mock payment provider</h1><p>Test page — no real money moves.</p><p>Pay <strong>${esc(s.currency)} ${(s.amountCents / 100).toFixed(2)}</strong> for reference <code>${esc(s.reference)}</code>.</p><p>Status: ${esc(s.status)}</p>${s.status === 'open' ? `<form method="post" action="/payments/checkout/${esc(s.id)}/pay"><button>Pay</button></form><form method="post" action="/payments/checkout/${esc(s.id)}/decline"><button>Decline</button></form>` : ''}`),
    );
  });

  const settle = (outcome: 'pay' | 'decline') => async (req: { params: unknown }, reply: { code: (n: number) => { send: (b: unknown) => unknown }; redirect: (u: string) => unknown }) => {
    const s = state.sessions.get((req.params as { id: string }).id);
    if (!s) return reply.code(404).send({ error: 'not found' });
    if (s.status !== 'open') return reply.code(409).send({ error: `session already ${s.status}` });
    s.status = outcome === 'pay' ? 'succeeded' : 'failed';
    s.paymentId = `pay_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const event = {
      id: `evt_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
      type: outcome === 'pay' ? 'payment.succeeded' : 'payment.failed',
      created: now().toISOString(),
      data: { paymentId: s.paymentId, checkoutSessionId: s.id, amountCents: s.scenario === 'amount_mismatch' ? s.amountCents - 100 : s.amountCents, currency: s.currency, reference: s.reference, metadata: s.metadata },
    };
    const send = () => deliver('payments', paymentsSecret, event);
    if (s.scenario === 'delayed') setTimeout(() => void send(), 5_000);
    else {
      await send();
      if (s.scenario === 'duplicate') await send(); // same event id twice (INT-T-06)
    }
    const target = outcome === 'pay' ? s.successUrl : s.cancelUrl;
    return target ? reply.redirect(target) : reply.code(200).send({ id: s.id, status: s.status, paymentId: s.paymentId });
  };
  app.post('/payments/checkout/:id/pay', settle('pay'));
  app.post('/payments/checkout/:id/decline', settle('decline'));

  app.get('/payments/payments/:id', async (req, reply) => {
    const s = [...state.sessions.values()].find((x) => x.paymentId === (req.params as { id: string }).id);
    if (!s) return reply.code(404).send({ error: 'not found' });
    return { id: s.paymentId, status: s.status, amountCents: s.amountCents, currency: s.currency, reference: s.reference };
  });

  // ------------------------------------------------------------------ bank (INT-01)
  app.post('/bank/pay-ins', async (req, reply) => {
    const items = (req.body as { payIns?: PayIn[] })?.payIns ?? [];
    state.payIns.push(...items);
    return reply.code(201).send({ count: state.payIns.length });
  });

  app.get('/bank/statements', async (req, reply) => {
    const q = req.query as { account?: string; month?: string; format?: string; scheme?: string; lots?: string };
    const month = q.month ?? now().toISOString().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return reply.code(422).send({ error: 'month must be YYYY-MM' });
    // Pay-ins posted by the test/demo, else derived from seed CRNs (default: Harbour View, CTS 50123, 12 lots).
    const payIns = state.payIns.length >= 23 ? state.payIns : seedPayIns(crnsFor(q.scheme ?? 'CTS 50123', Number(q.lots ?? 12)), month);
    const lines = generateStatement(payIns, { month });
    const account = q.account ?? '064000-10050123';
    if (q.format === 'camt053') return reply.type('application/xml').send(toCamt053(lines, account, 1_000_000));
    if (q.format === 'json') return { account, month, lines };
    return reply.type('text/csv').header('content-disposition', `attachment; filename="statement-${month}.csv"`).send(toCsv(lines, 1_000_000));
  });

  app.post('/bank/payments', async (req, reply) => {
    const b = (req.body ?? {}) as { amountCents?: number; bsb?: string; accountNo?: string; reference?: string };
    if (!Number.isSafeInteger(b.amountCents) || !b.bsb || !b.accountNo) return reply.code(422).send({ error: 'amountCents, bsb and accountNo are required' });
    const id = `bp_${randomUUID().slice(0, 8)}`;
    state.bankPayments.set(id, { id, status: b.reference?.includes('FAIL') ? 'rejected' : 'accepted', amountCents: b.amountCents! });
    return reply.code(201).send(state.bankPayments.get(id));
  });
  app.get('/bank/payments/:id', async (req, reply) => state.bankPayments.get((req.params as { id: string }).id) ?? reply.code(404).send({ error: 'not found' }));

  // ------------------------------------------------------------------ collections (INT-03)
  const STEPS = ['sent', 'acknowledged', 'in_progress', 'settled'] as const;
  const step = opts.collectionsStepSeconds ?? Number(process.env.MOCK_COLLECTIONS_STEP_SECONDS ?? 120);
  app.post('/collections/referrals', async (req, reply) => {
    const b = (req.body ?? {}) as { reference?: string; amountCents?: number; metadata?: Record<string, unknown> };
    if (!b.reference || !Number.isSafeInteger(b.amountCents)) return reply.code(422).send({ error: 'reference and amountCents are required' });
    // metadata is echoed on every status webhook (as for payments), so Vertex can find the tenant.
    const r = { id: `ref_${randomUUID().slice(0, 8)}`, reference: b.reference, amountCents: b.amountCents!, metadata: b.metadata ?? {}, createdAt: now().getTime(), status: 'sent' as string };
    state.referrals.set(r.id, r);
    return reply.code(201).send({ id: r.id, status: r.status });
  });
  /** Advances every referral to the status its age implies and emits referral.status_changed for each change. */
  app.post('/collections/_tick', async () => {
    let changed = 0;
    for (const r of state.referrals.values()) {
      const target = STEPS[Math.min(STEPS.length - 1, Math.floor((now().getTime() - r.createdAt) / (step * 1000)))]!;
      if (target !== r.status) {
        const from = r.status;
        r.status = target;
        changed++;
        await deliver('collections', collectionsSecret, { id: `evt_${randomUUID().slice(0, 12)}`, type: 'referral.status_changed', created: now().toISOString(), data: { referralId: r.id, reference: r.reference, from, to: target, metadata: r.metadata } });
      }
    }
    return { changed };
  });
  app.get('/collections/referrals/:id', async (req, reply) => state.referrals.get((req.params as { id: string }).id) ?? reply.code(404).send({ error: 'not found' }));

  // ------------------------------------------------------------------ resident app (INT-05)
  app.get('/resident-app', async (_req, reply) =>
    reply.type('text/html').send(
      html(
        'Mock resident app',
        `<h1>Mock resident app</h1><form method="post" action="/resident-app/submit"><p><label>External id <input name="externalId" required></label></p><p><label>Property id <input name="propertyId" required></label></p><p><label>Category <input name="category" value="plumbing"></label></p><p><label>Description <textarea name="description" required></textarea></label></p><p><label><input type="checkbox" name="accessGranted" value="true"> Access consent</label></p><button>Submit request</button></form><h2>Timeline</h2><table><tr><th>When</th><th>External id</th><th>Event</th><th>Status</th></tr>${state.timeline.map((t) => `<tr><td>${esc(t.at)}</td><td>${esc(t.externalId)}</td><td>${esc(t.event)}</td><td>${esc(t.status)}</td></tr>`).join('')}</table>`,
      ),
    ),
  );

  async function clientToken(): Promise<string | null> {
    const c = opts.residentClient ?? (process.env.MOCK_RESIDENT_CLIENT_ID ? { tokenUrl: process.env.MOCK_RESIDENT_TOKEN_URL ?? 'http://localhost:8080/realms/vertex/protocol/openid-connect/token', clientId: process.env.MOCK_RESIDENT_CLIENT_ID, clientSecret: process.env.MOCK_RESIDENT_CLIENT_SECRET ?? '' } : null);
    if (!c) return null;
    const res = await doFetch(c.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.clientId, client_secret: c.clientSecret }).toString() });
    if (!res.ok) return null;
    return ((await res.json()) as { access_token?: string }).access_token ?? null;
  }

  app.post('/resident-app/submit', async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, string>;
    if (!b.externalId || !b.propertyId || !b.description) return reply.code(422).send({ error: 'externalId, propertyId and description are required' });
    const token = await clientToken();
    // Field names follow docs/07-api/OPENAPI.yaml (propertyRef is the provider's property reference or a Vertex id).
    const payload = { externalId: b.externalId, propertyRef: b.propertyId, category: b.category ?? 'general', description: b.description, accessConsent: { granted: b.accessGranted === 'true' } };
    let status = 0;
    let body: unknown = null;
    try {
      const res = await doFetch(`${base}/integrations/resident-apps/mock/requests`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': `resident-${b.externalId}`, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(payload) });
      status = res.status;
      body = await res.json().catch(() => null);
    } catch (e) {
      body = { error: e instanceof Error ? e.message : String(e) };
    }
    state.timeline.push({ at: now().toISOString(), externalId: b.externalId, event: 'submitted', status: String(status) });
    return reply.code(status >= 200 && status < 300 ? 201 : 502).send({ vertexStatus: status, vertex: body });
  });

  /** Vertex → subscriber webhook (docs/07-api/WEBHOOKS.md: X-Vertex-Timestamp, X-Vertex-Signature). */
  app.post('/resident-app/webhooks', async (req, reply) => {
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? '';
    if (!verify(residentSecret, req.headers['x-vertex-timestamp'] as string | undefined, raw, req.headers['x-vertex-signature'] as string | undefined, Math.floor(now().getTime() / 1000))) return reply.code(401).send({ error: 'bad signature' });
    const e = JSON.parse(raw) as { type?: string; data?: { externalRef?: string; externalId?: string; status?: string } };
    state.timeline.push({ at: now().toISOString(), externalId: e.data?.externalRef ?? e.data?.externalId ?? '?', event: e.type ?? '?', status: e.data?.status ?? '' });
    return reply.code(204).send();
  });
  app.get('/resident-app/timeline', async () => ({ data: state.timeline }));

  // ------------------------------------------------------------------ sms
  const failureRate = opts.smsFailureRate ?? Number(process.env.MOCK_SMS_FAILURE_RATE ?? 0);
  app.post('/sms', async (req, reply) => {
    const b = (req.body ?? {}) as { to?: string; body?: string };
    if (!b.to || !/^\+?\d{8,15}$/.test(b.to) || !b.body) return reply.code(422).send({ error: 'to (E.164) and body are required' });
    const failed = random() < failureRate;
    const m = { id: `sms_${randomUUID().slice(0, 8)}`, to: b.to, body: b.body, status: failed ? 'failed' : 'delivered', at: now().toISOString() };
    state.sms.push(m);
    return reply.code(failed ? 502 : 201).send(m);
  });
  app.get('/sms', async () => ({ data: state.sms }));

  // ------------------------------------------------------------------ llm (scripted, CI only)
  app.post('/llm/v1/messages', async (req) => {
    const b = (req.body ?? {}) as { model?: string; system?: string; messages?: Array<{ role: string; content: unknown }> };
    const last = JSON.stringify(b.messages?.at(-1)?.content ?? '').toLowerCase();
    const fixture = LLM_FIXTURES.find((f) => f.match.test(last)) ?? LLM_FIXTURES.at(-1)!;
    const text = b.system?.startsWith('You are the Vertex assistant') && b.system.includes('Answer from the provided documents only.')
      ? documentReply(last, b.system)
      : fixture.text;
    return { id: `msg_mock_${randomUUID().slice(0, 8)}`, type: 'message', role: 'assistant', model: b.model ?? 'mock', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: last.length, output_tokens: text.length } };
  });

  // ------------------------------------------------------------------ admin
  app.get('/_admin', async (_req, reply) =>
    reply.type('text/html').send(
      html('Mocks admin', `<h1>Vertex mocks</h1><ul><li>Checkout sessions: ${state.sessions.size}</li><li>Webhooks sent: ${state.webhooks.length}</li><li>Referrals: ${state.referrals.size}</li><li>SMS: ${state.sms.length}</li><li>Resident timeline entries: ${state.timeline.length}</li></ul><p>Scenarios: payments <code>scenario</code> = normal | duplicate | delayed | amount_mismatch; SMS failure rate <code>MOCK_SMS_FAILURE_RATE</code>.</p><p><a href="/resident-app">Resident app</a> · <a href="/bank/statements?format=csv">Sample statement</a></p>`),
    ),
  );

  return app;
}

function createState() {
  return {
    sessions: new Map<string, Session>(),
    webhooks: [] as Array<{ kind: string; event: Record<string, unknown>; at: string }>,
    payIns: [] as PayIn[],
    bankPayments: new Map<string, { id: string; status: string; amountCents: number }>(),
    referrals: new Map<string, { id: string; reference: string; amountCents: number; metadata: Record<string, unknown>; createdAt: number; status: string }>(),
    timeline: [] as Array<{ at: string; externalId: string; event: string; status: string }>,
    sms: [] as Array<{ id: string; to: string; body: string; status: string; at: string }>,
  };
}

/** Deterministic assistant replies for CI (MOCK_INTEGRATIONS.md "LLM … mock-llm returns scripted responses"). */
export const LLM_FIXTURES: Array<{ match: RegExp; text: string }> = [
  { match: /pet|dog|cat/, text: 'By-law 12 allows one pet with committee approval [By-laws 2024 · p.7].' },
  { match: /arrears|overdue/, text: 'Three lots are in arrears; the largest balance is lot 11.' },
  {
    match: /mismatch/,
    text: JSON.stringify({
      supplierName: 'Apex Plumbing Pty Ltd',
      abn: '51824753556',
      invoiceNo: 'INV-2026-MISMATCH',
      invoiceDate: '2026-11-20',
      dueDate: '2026-12-04',
      amountCents: 125000,
      gstCents: 10000,
      subtotalCents: 100000,
      discountCents: 0,
      currency: 'AUD',
      suggestedAccountCode: '5200',
      lineItems: [{ description: 'Pipe repair with totals mismatch', amountCents: 100000, gstCents: 10000 }],
    }),
  },
  {
    match: /invoice|tax invoice|australian business number|abn/i,
    text: JSON.stringify({
      supplierName: 'Apex Plumbing Pty Ltd',
      abn: '51824753556',
      invoiceNo: 'INV-2026-001',
      invoiceDate: '2026-11-20',
      dueDate: '2026-12-04',
      amountCents: 110000,
      gstCents: 10000,
      subtotalCents: 100000,
      discountCents: 0,
      currency: 'AUD',
      suggestedAccountCode: '5200',
      lineItems: [{ description: 'Emergency pipe repair', amountCents: 100000, gstCents: 10000 }],
      bankDetails: { bsb: '064-000', accountNo: '12345678' },
    }),
  },
  { match: /.*/, text: 'This is a scripted mock-llm response.' },
];

function documentReply(question: string, system: string) {
  const sources = system.matchAll(/<source id="(doc:[\da-f-]+:p\d+)" title="[^"]*">([^<]*)<\/source>/gi);
  for (const [, id, content] of sources) {
    if (/\b(?:pets?|dogs?|cats?)\b/i.test(question) && /\bone pet with committee approval\b/i.test(content!)) {
      return `One pet is allowed with committee approval. [${id}]`;
    }
    if (/\b(?:summari[sz]e|minutes)\b/i.test(question) && /\bthe committee approved the painting levy\b/i.test(content!)) {
      return `The committee approved the painting levy. [${id}]`;
    }
  }
  return 'I could not find the answer in the available documents.';
}
