import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AiGateway, MessagesApiProvider } from '../../src/ai/ai.gateway';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let harness: Harness;
let lastPrompt = '';
let generated = 'Your outstanding balance is $125.00, due 2026-11-30.';
const server = createServer(async (req, res) => {
  let payload = '';
  for await (const chunk of req) payload += chunk;
  lastPrompt = (JSON.parse(payload) as { messages: Array<{ content: string }> }).messages[0]!.content;
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ model: 'mock', content: [{ type: 'text', text: generated }], usage: { input_tokens: 1, output_tokens: 1 } }));
});
beforeAll(async () => {
  vi.stubEnv('AI_RATE_LIMIT_USER_REQUESTS', '30');
  try { harness = await startHarness({ tenants: 1 }); } finally { vi.unstubAllEnvs(); }
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  harness.app.get(AiGateway).providers = [new MessagesApiProvider('mock', `http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'mock')];
  const model = await harness.call('POST', '/ai/models', { role: 'tenant_admin', body: {
    provider: 'mock', model: 'mock', capabilities: ['text_generation'], enabled: true,
  } });
  const settings = await harness.call('PATCH', '/ai/settings', { role: 'tenant_admin', body: {
    aiEnabled: true, defaultLlmModelId: model.json().id,
  } });
  expect(settings.statusCode).toBe(200);
  const result = await harness.call('POST', '/ai/conversations', { role: 'strata_manager', body: { product: 'strata' } });
  expect(result.statusCode).toBe(201);
}, 20_000);

afterAll(async () => { await harness?.close(); server.close(); });

describe('FX-11 owner email drafts', () => {
  it('uses only the uniquely matched owner’s active lot and outstanding charges', async () => {
    const tenant = harness.tenants[0]!;
    const manager = await harness.identity([{ role: 'strata_manager' }]);
    const contactId = randomUUID();
    await asTenant(harness.db, tenant, `INSERT INTO platform.contacts (id, tenant_id, kind, first_name, last_name, email, roles)
      VALUES ($1, $2, 'person', 'Alex', 'Owner', 'alex@example.test', ARRAY['owner'])`, [contactId, tenant]);
    const schemeId = randomUUID();
    await asTenant(harness.db, tenant, `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
      VALUES ($1, $2, 'Harbour View', 'CTS FX11', 'AU-QLD', '{}')`, [schemeId, tenant]);
    const lotId = randomUUID();
    await asTenant(harness.db, tenant, `INSERT INTO strata.lots (id, tenant_id, scheme_id, lot_number, entitlement, crn)
      VALUES ($1, $2, $3, '7', 10, 'FX11-7')`, [lotId, tenant, schemeId]);
    await asTenant(harness.db, tenant, `INSERT INTO strata.ownerships (id, tenant_id, lot_id, contact_id, valid_from)
      VALUES (gen_random_uuid(), $1, $2, $3, current_date - 100)`, [tenant, lotId, contactId]);
    await asTenant(harness.db, tenant, `INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, amount_cents, outstanding_cents, due_date)
      VALUES (gen_random_uuid(), $1, $2, $3, 'levy', 12500, 12500, '2026-11-30')`, [tenant, schemeId, lotId]);
    const result = await harness.call('POST', '/ai/drafts', {
      token: manager.token, body: { sourceEmail: { from: 'ALEX@example.test', subject: 'Balance', body: 'How much do I owe?' } },
    });
    expect(result.statusCode, result.body).toBe(201);
    expect(result.json()).toMatchObject({ status: 'generated', senderMatched: true });
    expect(result.json().warning).toBeUndefined();
    expect(lastPrompt).toContain('"balanceCents":12500');
    expect(lastPrompt).toContain('"oldestOutstandingDueDate":"2026-11-30"');
    const rows = await asTenant(harness.db, tenant, 'SELECT id, status, contact_id FROM ai.drafts WHERE id = $1', [result.json().id]);
    expect(rows.rows[0]).toMatchObject({ status: 'generated', contact_id: contactId });
    generated = 'Thank you for your message. A team member will review your enquiry and respond.';
  });

  it('treats duplicate sender addresses as unmatched', async () => {
    const tenant = harness.tenants[0]!;
    const manager = await harness.identity([{ role: 'strata_manager' }]);
    await asTenant(harness.db, tenant, `INSERT INTO platform.contacts (id, tenant_id, kind, first_name, email, roles)
      VALUES (gen_random_uuid(), $1, 'person', 'Duplicate', 'alex@example.test', ARRAY['owner'])`, [tenant]);
    const result = await harness.call('POST', '/ai/drafts', {
      token: manager.token, body: { sourceEmail: { from: 'alex@example.test', subject: 'Balance', body: 'How much do I owe?' } },
    });
    expect(result.statusCode).toBe(201);
    expect(result.json()).toMatchObject({ senderMatched: false });
    expect(lastPrompt).not.toContain('balanceCents');
  });

  it('does not provide owner account facts when the sender is unmatched', async () => {
    generated = 'Thank you for your message. A team member will review your enquiry and respond.';
    const manager = await harness.identity([{ role: 'strata_manager' }]);
    const result = await harness.call('POST', '/ai/drafts', {
      token: manager.token, body: { sourceEmail: { from: 'unknown@example.test', body: 'What do I owe?', subject: 'Balance' } },
    });
    expect(result.statusCode).toBe(201);
    expect(result.json()).toMatchObject({ status: 'generated', senderMatched: false });
    expect(result.json().warning).toContain('did not match');
    expect(lastPrompt).not.toContain('balanceCents');
  });

  it('requires ledger permission and supports staff edit and discard without sending', async () => {
    const noAccess = await harness.identity([{ role: 'tenant_admin' }]);
    expect((await harness.call('POST', '/ai/drafts', {
      token: noAccess.token, body: { sourceEmail: { from: 'unknown@example.test', body: 'Hello', subject: 'Hello' } },
    })).statusCode).toBe(403);
    const manager = await harness.identity([{ role: 'strata_manager' }]);
    const created = await harness.call('POST', '/ai/drafts', {
      token: manager.token, body: { sourceEmail: { from: 'another@example.test', body: 'Hello', subject: 'Hello' } },
    });
    const id = created.json().id as string;
    const edited = await harness.call('PATCH', `/ai/drafts/${id}`, { token: manager.token, body: { draft: 'We received your message.' } });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ status: 'edited', draft: 'We received your message.' });
    expect((await harness.call('POST', `/ai/drafts/${id}/discard`, { token: manager.token })).statusCode).toBe(201);
    expect((await harness.call('POST', `/ai/drafts/${id}/send`, { token: manager.token })).statusCode).toBe(404);
  });
});
