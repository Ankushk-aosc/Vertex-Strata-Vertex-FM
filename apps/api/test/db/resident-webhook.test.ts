/**
 * INT-T-14 (VX-043): on completion of a work order raised through the resident app, the subscriber receives a signed
 * webhook with status, completed_at and a signed photo URL. A failing subscriber makes the event fail (so the worker
 * retries it); a later delivery succeeds once and is not repeated.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toEnvelope } from '../../src/events/relay';
import { ResidentAppWebhookConsumer, signWebhook } from '../../src/fm/work/resident-webhook.consumer';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let server: Server;
let status = 204;
const got: Array<{ headers: IncomingMessage['headers']; body: string }> = [];

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got.push({ headers: req.headers, body });
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  process.env.RESIDENT_APP_WEBHOOK_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/resident-app/webhooks`;
  h = await startHarness({ tenants: 1 });
});
afterAll(async () => {
  delete process.env.RESIDENT_APP_WEBHOOK_URL;
  server.close();
  await h?.close();
});

describe('resident-app status webhook (INT-T-14)', () => {
  it('delivers a signed completion with completed_at and a signed photo URL; a failed delivery is retried', async () => {
    const t = h.tenants[0]!;
    const coord = (method: 'POST' | 'GET', url: string, body?: unknown) => h.call(method, url, { role: 'fm_coordinator', body });
    const property = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Resident Site' } })).json().id;
    const sr = (await coord('POST', '/fm/service-requests', { propertyId: property, category: 'plumbing', description: 'Leaking tap', external: { provider: 'mock-resident-app', externalId: 'RA-7001' } })).json();
    const wo = (await coord('POST', `/fm/service-requests/${sr.id}/triage`, { priority: 'P3', category: 'plumbing' })).json();
    const tech = await h.identity([{ role: 'technician' }]);
    const technicianId = randomUUID();
    await asTenant(h.db, t, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, t, tech.userId]);
    const doc = randomUUID();
    await asTenant(h.db, t, "INSERT INTO platform.documents (id, tenant_id, kind, title, mime, size_bytes, sha256, storage_key, scan_status) VALUES ($1, $2, 'wo_photo', 'after.jpg', 'image/jpeg', 1000, $3, $4, 'clean')", [doc, t, 'b'.repeat(64), `docs/${doc}`]);
    const as = (url: string, body: unknown) => h.call('POST', url, { token: tech.token, body });
    await coord('POST', `/fm/work-orders/${wo.id}/assign`, { technicianId });
    await as(`/fm/work-orders/${wo.id}/transitions`, { to: 'accepted', clientEventId: randomUUID() });
    await as(`/fm/work-orders/${wo.id}/check-in`, { clientEventId: randomUUID() });
    await as(`/fm/work-orders/${wo.id}/transitions`, { to: 'in_progress', clientEventId: randomUUID() });
    await as(`/fm/work-orders/${wo.id}/evidence`, { documentId: doc, kind: 'after' });
    await as(`/fm/work-orders/${wo.id}/time-entries`, { minutes: 30 });
    expect((await as(`/fm/work-orders/${wo.id}/transitions`, { to: 'completed', clientEventId: randomUUID() })).json().status).toBe('completed');

    const row = (await asTenant(h.db, t, "SELECT * FROM platform.outbox_events WHERE type = 'fm.workorder.completed' AND payload->>'workOrderId' = $1", [wo.id])).rows[0];
    const consumer = h.app.get(ResidentAppWebhookConsumer);

    status = 503; // subscriber down → the event fails and stays unprocessed, so the worker retries it
    await expect(consumer.process(toEnvelope(row))).rejects.toThrow(/returned 503/);
    status = 204;
    expect(await consumer.process(toEnvelope(row))).toBe(true);
    expect(await consumer.process(toEnvelope(row))).toBe(false); // delivered once

    const delivered = got.at(-1)!;
    const ts = Number(delivered.headers['x-vertex-timestamp']);
    expect(delivered.headers['x-vertex-signature']).toBe(signWebhook('dev-only-mock-resident-secret', ts, delivered.body));
    const payload = JSON.parse(delivered.body);
    expect(payload).toMatchObject({ type: 'fm.workorder.completed', data: { provider: 'mock-resident-app', externalRef: 'RA-7001', status: 'completed', workOrderNumber: wo.number } });
    expect(payload.data.completed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(payload.data.photoUrl).toMatch(new RegExp(`docs/${doc}`));
    expect(payload.data.photoUrl).toMatch(/X-Amz-Signature=/);
  });

  it('sends nothing for a work order that did not come from the resident app', async () => {
    const before = got.length;
    const t = h.tenants[0]!;
    const property = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Staff Site' } })).json().id;
    const wo = (await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId: property, priority: 'P3', category: 'hvac', description: 'Filter' } })).json();
    await h.call('POST', `/fm/work-orders/${wo.id}/transitions`, { role: 'fm_coordinator', body: { to: 'cancelled', clientEventId: randomUUID() } });
    const row = (await asTenant(h.db, t, "SELECT * FROM platform.outbox_events WHERE type = 'fm.workorder.cancelled' AND payload->>'workOrderId' = $1", [wo.id])).rows[0];
    expect(await h.app.get(ResidentAppWebhookConsumer).process(toEnvelope(row))).toBe(true);
    expect(got.length).toBe(before);
  });
});
