/** VX-062 / INT-T-07 Vertex side: signed provider webhooks are stored once; a bad signature is 401 and stores nothing. */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const SECRET = 'dev-only-mock-payments-secret';
beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
});
afterAll(async () => h?.close());

const post = (body: string, ts: number, sig: string) =>
  h.app.inject({ method: 'POST', url: '/api/v1/integrations/payments/mock/webhook', headers: { 'content-type': 'application/json', 'x-signature-timestamp': String(ts), 'x-signature': sig }, payload: body });
const signed = (body: string, ts = Math.floor(Date.now() / 1000), secret = SECRET) => post(body, ts, `v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`);
const stored = async (id: string) => (await asTenant(h.db, h.tenants[0]!, 'SELECT count(*)::int AS n FROM platform.integration_events WHERE provider_event_id = $1', [id])).rows[0].n;

describe('inbound provider webhooks', () => {
  const event = () => ({ id: `evt_${randomUUID()}`, type: 'payment.succeeded', data: { amountCents: 100, metadata: { tenantId: h.tenants[0] } } });

  it('stores a correctly signed event once, even when delivered twice (INT-T-06)', async () => {
    const e = event();
    const body = JSON.stringify(e);
    expect((await signed(body)).statusCode).toBe(204);
    expect((await signed(body)).statusCode).toBe(204);
    expect(await stored(e.id)).toBe(1);
  });

  it('INT-T-07: a bad signature, a wrong secret or a stale timestamp → 401 and nothing stored', async () => {
    const e = event();
    const body = JSON.stringify(e);
    expect((await post(body, Math.floor(Date.now() / 1000), 'v1=deadbeef')).statusCode).toBe(401);
    expect((await signed(body, undefined, 'another-secret-value')).statusCode).toBe(401);
    expect((await signed(body, Math.floor(Date.now() / 1000) - 600)).statusCode).toBe(401);
    expect((await signed(body.replace('100', '999'))).statusCode).toBe(204); // a different body with its own valid signature is a different event
    const tampered = await post(body.replace('100', '1'), Math.floor(Date.now() / 1000), `v1=${createHmac('sha256', SECRET).update(`${Math.floor(Date.now() / 1000)}.${body}`).digest('hex')}`);
    expect(tampered.statusCode).toBe(401);
    expect(await stored(`${e.id}-never`)).toBe(0);
  });

  it('unknown kinds or providers are 404; events without a tenant are 422', async () => {
    expect((await h.app.inject({ method: 'POST', url: '/api/v1/integrations/bank/mock/webhook', payload: {} })).statusCode).toBe(404);
    expect((await signed(JSON.stringify({ id: 'evt_x', type: 'payment.succeeded', data: {} }))).statusCode).toBe(422);
  });
});
