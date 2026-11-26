/**
 * VX-066 provider layer: the gateway falls back from a failing provider (unreachable, timeout, HTTP 500, malformed
 * body) to the next, reports which one answered, and returns 503 AI_UNAVAILABLE — keeping the user's message — when
 * none can. Conversations are the caller's own; the permission is ai.assistant.use. Fake providers run locally here;
 * the real Anthropic API is not called (no key; decision D-15).
 */
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiGateway, MessagesApiProvider } from '../../src/ai/ai.gateway';
import { AiRateLimit } from '../../src/ai/ai-rate-limit';
import { loadConfig } from '../../src/config';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let ai: AiGateway;
const servers: Server[] = [];
const received: Array<{ path: string; body: { model?: string; system?: string; messages?: unknown[] } }> = [];

/** A fake Messages-API endpoint with a chosen behaviour. */
async function fake(behaviour: 'ok' | 'slow' | 'http500' | 'malformed' | 'empty'): Promise<string> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      received.push({ path: req.url ?? '', body: raw ? JSON.parse(raw) : {} });
      if (behaviour === 'slow') return void setTimeout(() => res.end('{}'), 3_000);
      if (behaviour === 'http500') return void res.writeHead(500).end('boom');
      if (behaviour === 'malformed') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"content": "not-an-array"');
      if (behaviour === 'empty') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"content": []}');
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ model: 'fake-model', content: [{ type: 'text', text: 'Three lots are in arrears.' }], usage: { input_tokens: 12, output_tokens: 6 } }));
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const chain = (...p: Array<[string, string]>) => (ai.providers = p.map(([name, url]) => new MessagesApiProvider(name, url, 'test-model', undefined, 500)));
const send = (id: string, content: string, role = 'strata_manager') => h.call('POST', `/ai/conversations/${id}/messages`, { role, body: { content } });
const newConversation = async (role = 'strata_manager') => (await h.call('POST', '/ai/conversations', { role, body: { product: 'strata' } })).json().id as string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  ai = h.app.get(AiGateway);
});
afterAll(async () => {
  for (const s of servers) s.close();
  await h?.close();
});

describe('provider fallback', () => {
  it('uses the primary provider when it answers', async () => {
    chain(['primary', await fake('ok')], ['mock', await fake('ok')]);
    const id = await newConversation();
    const res = await send(id, 'Which lots are in arrears?');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ provider: 'primary', fallbackUsed: false, message: { role: 'assistant', content: 'Three lots are in arrears.' } });
    const last = received.at(-1)!;
    expect(last.path).toBe('/v1/messages');
    expect(last.body.messages).toEqual([{ role: 'user', content: 'Which lots are in arrears?' }]);
    expect(last.body.system).toMatch(/cannot change data/);
  });

  it.each([
    ['unreachable', 'unavailable'],
    ['slow', 'timeout'],
    ['http500', 'http_error'],
    ['malformed', 'malformed'],
    ['empty', 'malformed'],
  ] as const)('falls back to the next provider when the primary is %s', async (behaviour, outcome) => {
    const primary = behaviour === 'unreachable' ? 'http://127.0.0.1:9' : await fake(behaviour);
    chain(['primary', primary], ['mock', await fake('ok')]);
    const res = await send(await newConversation(), 'hello');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ provider: 'mock', fallbackUsed: true, attempts: [{ provider: 'primary', outcome }, { provider: 'mock', outcome: 'ok' }] });
  });

  it('returns 503 AI_UNAVAILABLE when every provider fails, and keeps the user message for a retry', async () => {
    chain(['primary', await fake('http500')], ['mock', await fake('malformed')]);
    const id = await newConversation();
    const res = await send(id, 'Are we over budget?');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ code: 'AI_UNAVAILABLE' });
    const convo = (await h.call('GET', `/ai/conversations/${id}`, { role: 'strata_manager' })).json();
    expect(convo.messages.map((m: { role: string; content: string }) => `${m.role}:${m.content}`)).toEqual(['user:Are we over budget?']);
    chain(['mock', await fake('ok')]);
    expect((await send(id, 'Are we over budget?')).statusCode).toBe(201); // retry works once a provider is back
  });

  it('with no provider configured it is unavailable, not a made-up answer', async () => {
    ai.providers = [];
    const res = await send(await newConversation(), 'hello');
    expect(res.statusCode).toBe(503);
    expect(res.json().extensions?.attempts ?? res.json().attempts).toEqual([{ provider: 'none', outcome: 'not_configured' }]);
  });

  it('serves SSE when requested and persists the answer before the done event', async () => {
    chain(['mock', await fake('ok')]);
    const id = await newConversation();
    const res = await h.call('POST', `/ai/conversations/${id}/messages`, {
      role: 'strata_manager', headers: { accept: 'text/event-stream' }, body: { content: 'Hello' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.body).toContain('event: tokens\ndata: {"text":"Three lots are in arrears."}');
    const history = await h.call('GET', `/ai/conversations/${id}`, { role: 'strata_manager' });
    expect(res.body).toContain(`event: done\ndata: {"messageId":"${history.json().messages[1].id}"}`);
  });

  it('rejects an exhausted tenant budget before calling the provider (AIT-19)', async () => {
    chain(['mock', await fake('ok')]);
    const conversation = await h.call('POST', '/ai/conversations', { role: 'strata_manager', tenant: 1, body: { product: 'strata' } });
    expect(conversation.statusCode).toBe(201);
    const id = conversation.json().id;
    const month = new Date().toISOString().slice(0, 7) + '-01';
    const tenant = h.tenants[1]!;
    const before = received.length;
    await asTenant(h.db, tenant, 'INSERT INTO ai.usage (tenant_id, month, cost_micro_usd) VALUES ($1, $2, 50000000)', [tenant, month]);
    const res = await h.call('POST', `/ai/conversations/${id}/messages`, { role: 'strata_manager', tenant: 1, body: { content: 'Hello' } });
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('AI_BUDGET_EXCEEDED');
    expect(received).toHaveLength(before);
  });

  it('allows 10 messages per user and rate-limits the next one before provider invocation', async () => {
    chain(['mock', await fake('ok')]);
    const { token } = await h.identity([{ role: 'strata_manager' }]);
    const conversation = await h.call('POST', '/ai/conversations', { token, body: { product: 'strata' } });
    expect(conversation.statusCode).toBe(201);
    const path = '/ai/conversations/' + conversation.json().id + '/messages';
    const before = received.length;
    const inputTokens = async () => {
      const usage = await asTenant(h.db, h.tenants[0]!, 'SELECT sum(input_tokens) AS input FROM ai.usage');
      return Number(usage.rows[0].input);
    };
    const tokensBefore = await inputTokens();
    for (let i = 0; i < 10; i++) {
      const accepted = await h.call('POST', path, { token, body: { content: 'Hello' } });
      expect(accepted.statusCode).toBe(201);
    }
    const rejected = await h.call('POST', path, { token, body: { content: 'Hello again' } });
    expect(rejected.statusCode).toBe(429);
    expect(rejected.json().code).toBe('RATE_LIMITED');
    expect(Number(rejected.headers['retry-after'])).toBeGreaterThan(0);
    expect(received).toHaveLength(before + 10);
    expect(await inputTokens() - tokensBefore).toBe(120);
  });

  it('blocks an obfuscated test card number before persistence and provider access', async () => {
    chain(['mock', await fake('ok')]);
    const id = await newConversation();
    const before = received.length;
    const response = await send(id, 'My card is 4242 4242 42\u200b42 4242');
    expect(response.statusCode).toBe(422);
    expect(received).toHaveLength(before);
    const history = await h.call('GET', '/ai/conversations/' + id, { role: 'strata_manager' });
    expect(history.json().messages).toEqual([]);
  });
});

describe('assistant rate limits with Redis', () => {
  const setup = (seconds: string) => new AiRateLimit(loadConfig({
    ...process.env, NODE_ENV: 'test', AI_RATE_LIMIT_USER_REQUESTS: '2',
    AI_RATE_LIMIT_TENANT_REQUESTS: '3', AI_RATE_LIMIT_WINDOW_SECONDS: seconds,
  }));

  it('atomically shares a tenant quota across users without charging requests rejected by the user quota', async () => {
    const limiter = setup('60');
    const tenant = randomUUID();
    try {
      await limiter.take(tenant, 'first');
      await limiter.take(tenant, 'first');
      await expect(limiter.take(tenant, 'first')).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfter: expect.any(Number) });
      const results = await Promise.allSettled([limiter.take(tenant, 'second'), limiter.take(tenant, 'third')]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results).toContainEqual({ status: 'rejected', reason: expect.objectContaining({ status: 429, code: 'RATE_LIMITED' }) });
    } finally {
      await limiter.onModuleDestroy();
    }
  });

  it('isolates quotas across tenants even for the same user', async () => {
    const limiter = setup('60');
    const tenant = randomUUID();
    try {
      await limiter.take(tenant, 'first');
      await limiter.take(tenant, 'first');
      await limiter.take(tenant, 'second');
      await expect(limiter.take(tenant, 'first')).rejects.toMatchObject({ status: 429 });
      await expect(limiter.take(randomUUID(), 'first')).resolves.toBeUndefined();
    } finally {
      await limiter.onModuleDestroy();
    }
  });

  it('accepts requests again after both rolling windows clear', async () => {
    const limiter = setup('1');
    const tenant = randomUUID();
    try {
      await limiter.take(tenant, 'first');
      await limiter.take(tenant, 'first');
      await limiter.take(tenant, 'second');
      await expect(limiter.take(tenant, 'first')).rejects.toMatchObject({ status: 429, retryAfter: 1 });
      await new Promise((resolve) => setTimeout(resolve, 1_050));
      await expect(limiter.take(tenant, 'first')).resolves.toBeUndefined();
    } finally {
      await limiter.onModuleDestroy();
    }
  });
});

describe('access', () => {
  it('filters the compatibility Strata summary by scheme and tenant scope', async () => {
    const allowed = randomUUID();
    const outside = randomUUID();
    const otherTenant = randomUUID();
    const seed = (tenant: string, id: string) => asTenant(h.db, tenant,
      "INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address) VALUES ($1::uuid, $2, 'Harbour View', $1::uuid::text, 'NSW', '{}')",
      [id, tenant]);
    await seed(h.tenants[0]!, allowed);
    await seed(h.tenants[0]!, outside);
    await seed(h.tenants[1]!, otherTenant);
    const { token } = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: allowed }]);
    const conversation = await h.call('POST', '/ai/conversations', { token, body: { product: 'strata' } });
    expect(conversation.statusCode).toBe(201);
    const response = await h.call('POST', '/ai/conversations/' + conversation.json().id + '/tools', {
      token, body: { tool: 'strata_scheme_summary' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().summary).toMatchObject({ schemeCount: 1, schemes: [{ id: allowed, name: 'Harbour View' }] });
  });

  it('a conversation is its owner’s only; other tenants and roles without ai.assistant.use are refused', async () => {
    chain(['mock', await fake('ok')]);
    const id = await newConversation('strata_manager');
    expect((await h.call('GET', `/ai/conversations/${id}`, { role: 'strata_accountant' })).statusCode).toBe(404); // another user
    expect((await h.call('GET', `/ai/conversations/${id}`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    expect((await h.call('POST', '/ai/conversations', { role: 'owner', body: {} })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: `/api/v1/ai/conversations/${id}/messages`, payload: { content: 'x' } })).statusCode).toBe(401);
    expect((await send(id, '')).statusCode).toBe(422);
  });
});

describe('task proposals (AIT-09, AIT-11, AIT-24)', () => {
  const create = async (title: string, args: Record<string, unknown> = {}, token?: string) => {
    const conversation = await h.call('POST', '/ai/conversations', { token, role: 'strata_manager', body: { product: 'strata' } });
    expect(conversation.statusCode).toBe(201);
    return h.call('POST', `/ai/conversations/${conversation.json().id}/proposals`, { token, role: 'strata_manager', body: { action: 'create_task', args: { title, ...args } } });
  };
  const confirm = (id: string, token?: string) => h.call('POST', `/ai/proposals/${id}/confirm`, { token, role: 'strata_manager' });
  const seedLot = async (tenant = h.tenants[0]!) => {
    const scheme = randomUUID();
    const lot = randomUUID();
    await asTenant(h.db, tenant, "INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address) VALUES ($1::uuid, $2, 'Task test', $1::uuid::text, 'NSW', '{}')", [scheme, tenant]);
    await asTenant(h.db, tenant, "INSERT INTO strata.lots (id, tenant_id, scheme_id, lot_number, entitlement, crn) VALUES ($1::uuid, $2, $3, '7', 1, $1::uuid::text)", [lot, tenant, scheme]);
    return { scheme, lot };
  };

  it('allows a scoped manager to assign a linked task to another active tenant member on confirmation', async () => {
    const { scheme, lot } = await seedLot();
    const manager = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: scheme }]);
    const assignee = await h.identity([{ role: 'strata_manager' }]);
    const proposal = await create('Assigned lot follow-up', { assigneeUserId: assignee.userId, entityType: 'lot', entityId: lot }, manager.token);
    expect(proposal.statusCode).toBe(201);
    expect((await confirm(proposal.json().id, assignee.token)).statusCode).toBe(404);
    const response = await confirm(proposal.json().id, manager.token);
    expect(response.statusCode).toBe(201);
    const taskId = response.json().result.taskId;
    const task = await asTenant(h.db, h.tenants[0]!, 'SELECT assignee_user_id, entity_type, entity_id FROM platform.tasks WHERE id = $1', [taskId]);
    expect(task.rows).toEqual([{ assignee_user_id: assignee.userId, entity_type: 'lot', entity_id: lot }]);
    const audit = await asTenant(h.db, h.tenants[0]!, "SELECT actor_type, on_behalf_of FROM platform.audit_events WHERE action = 'task.created' AND entity_id = $1", [taskId]);
    expect(audit.rows).toEqual([{ actor_type: 'ai', on_behalf_of: manager.userId }]);
  });

  it('rejects assignment when the actor can read the linked lot but cannot manage tasks in its scope', async () => {
    const allowed = await seedLot();
    const outside = await seedLot();
    const manager = await h.identity([
      { role: 'strata_manager', scopeType: 'scheme', scopeId: allowed.scheme },
      { role: 'owner', scopeType: 'lot', scopeId: outside.lot },
    ]);
    const assignee = await h.identity([{ role: 'strata_manager' }]);
    const response = await create('Out of scope task', { assigneeUserId: assignee.userId, entityType: 'lot', entityId: outside.lot }, manager.token);
    expect(response.statusCode).toBe(403);
  });

  it('applies an own task grant when the broader grant does not cover the lot', async () => {
    const allowed = await seedLot();
    const outside = await seedLot();
    const actor = await h.identity([
      { role: 'strata_manager', scopeType: 'scheme', scopeId: allowed.scheme },
      { role: 'owner', scopeType: 'lot', scopeId: outside.lot },
      { role: 'technician' },
    ]);
    const other = await h.identity([{ role: 'technician' }]);
    const args = { entityType: 'lot', entityId: outside.lot };
    expect((await create('Own grant cannot delegate', { ...args, assigneeUserId: other.userId }, actor.token)).statusCode).toBe(403);
    expect((await create('Own grant allows self-assignment', { ...args, assigneeUserId: actor.userId }, actor.token)).statusCode).toBe(201);
  });

  it('rejects a cross-tenant assignee and invalid entity references at proposal time', async () => {
    const otherTenant = await h.identity([{ role: 'strata_manager' }], 1);
    const otherLot = await seedLot(h.tenants[1]!);
    expect((await create('Cross-tenant task', { assigneeUserId: otherTenant.userId })).statusCode).toBe(404);
    expect((await create('Cross-tenant lot', { entityType: 'lot', entityId: otherLot.lot })).statusCode).toBe(404);
    expect((await create('Missing lot', { entityType: 'lot', entityId: randomUUID() })).statusCode).toBe(404);
    expect((await create('Incomplete link', { entityType: 'lot' })).statusCode).toBe(400);
    expect((await create('Unsupported link', { entityType: 'unknown', entityId: randomUUID() })).statusCode).toBe(400);
  });

  it('rechecks active membership and lot validity at confirmation', async () => {
    const tenant = h.tenants[0]!;
    const { lot } = await seedLot();
    const assignee = await h.identity([{ role: 'strata_manager' }]);
    const title = 'Check task references again';
    const proposal = await create(title, { assigneeUserId: assignee.userId, entityType: 'lot', entityId: lot });
    expect(proposal.statusCode).toBe(201);
    await asTenant(h.db, tenant, "UPDATE platform.memberships SET status = 'disabled' WHERE tenant_id = $1 AND user_id = $2", [tenant, assignee.userId]);
    expect((await confirm(proposal.json().id)).statusCode).toBe(404);
    await asTenant(h.db, tenant, "UPDATE platform.memberships SET status = 'active' WHERE tenant_id = $1 AND user_id = $2", [tenant, assignee.userId]);
    await asTenant(h.db, tenant, 'UPDATE strata.lots SET deleted_at = now() WHERE id = $1', [lot]);
    expect((await confirm(proposal.json().id)).statusCode).toBe(404);
    const tasks = await asTenant(h.db, tenant, 'SELECT id FROM platform.tasks WHERE title = $1', [title]);
    expect(tasks.rows).toEqual([]);
  });

  it('rechecks the task grant from the database even when the confirming principal was cached', async () => {
    const tenant = h.tenants[0]!;
    const manager = await h.identity([{ role: 'strata_manager' }, { role: 'strata_accountant' }]);
    const proposal = await create('Check current task permission', {}, manager.token);
    expect(proposal.statusCode).toBe(201);
    await asTenant(h.db, tenant, "DELETE FROM platform.role_assignments WHERE membership_id IN (SELECT id FROM platform.memberships WHERE tenant_id = $1 AND user_id = $2)", [tenant, manager.userId]);
    expect((await confirm(proposal.json().id, manager.token)).statusCode).toBe(403);
    const row = await asTenant(h.db, tenant, 'SELECT status, result FROM ai.action_proposals WHERE id = $1', [proposal.json().id]);
    expect(row.rows).toEqual([{ status: 'proposed', result: null }]);
  });

  it('creates exactly one task after concurrent confirmations and attributes the task to AI', async () => {
    const title = 'Call lot 7 owner for VX-066 test';
    const proposal = await create(title);
    expect(proposal.statusCode).toBe(201);
    const id = proposal.json().id;
    const before = await asTenant(h.db, h.tenants[0]!, 'SELECT id FROM platform.tasks WHERE title = $1', [title]);
    expect(before.rows).toHaveLength(0);
    const replies = await Promise.all([confirm(id), confirm(id)]);
    expect(replies.map((reply) => reply.statusCode).sort()).toEqual([201, 409]);
    const after = await asTenant(h.db, h.tenants[0]!, 'SELECT id, assignee_user_id FROM platform.tasks WHERE title = $1', [title]);
    expect(after.rows).toHaveLength(1);
    const task = after.rows[0];
    const audit = await asTenant(h.db, h.tenants[0]!, "SELECT actor_type, on_behalf_of FROM platform.audit_events WHERE action = 'task.created' AND entity_id = $1", [task.id]);
    expect(audit.rows).toEqual([{ actor_type: 'ai', on_behalf_of: task.assignee_user_id }]);
  });

  it('persists expiry and returns 410 for subsequent confirmation attempts', async () => {
    const proposal = await create('Expired VX-066 proposal');
    expect(proposal.statusCode).toBe(201);
    const { id, expiresAt } = proposal.json();
    expect(new Date(expiresAt).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
    await asTenant(h.db, h.tenants[0]!, "UPDATE ai.action_proposals SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    const first = await confirm(id);
    expect(first.statusCode).toBe(410);
    expect(first.json().code).toBe('PROPOSAL_EXPIRED');
    expect((await confirm(id)).statusCode).toBe(410);
    const stored = await asTenant(h.db, h.tenants[0]!, 'SELECT status FROM ai.action_proposals WHERE id = $1', [id]);
    expect(stored.rows).toEqual([{ status: 'expired' }]);
  });
});
