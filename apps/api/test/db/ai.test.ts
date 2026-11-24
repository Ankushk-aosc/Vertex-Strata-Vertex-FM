/**
 * VX-066 provider layer: the gateway falls back from a failing provider (unreachable, timeout, HTTP 500, malformed
 * body) to the next, reports which one answered, and returns 503 AI_UNAVAILABLE — keeping the user's message — when
 * none can. Conversations are the caller's own; the permission is ai.assistant.use. Fake providers run locally here;
 * the real Anthropic API is not called (no key; decision D-15).
 */
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiGateway, MessagesApiProvider } from '../../src/ai/ai.gateway';
import { type Harness, startHarness } from '../support/api-harness';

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
});

describe('access', () => {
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
