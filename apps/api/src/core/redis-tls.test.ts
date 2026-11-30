/**
 * AWS readiness (DEP-01): ElastiCache with encryption in transit is reached with a `rediss://` URL. Both Redis
 * connections built from REDIS_URL (BullMQ queues, the /readyz PING) must use TLS for it and stay plain for
 * `redis://` (local compose, CI).
 */
import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { redisConnection } from '../events/events.module';
import { checkRedis } from './readiness';

const servers: Array<ReturnType<typeof createServer>> = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

/** A plain-TCP fake Redis answering PING; records whether a client spoke plain RESP to it. */
async function fakeRedis() {
  const seen: string[] = [];
  const server = createServer((sock) => {
    sock.on('data', (chunk) => {
      const text = chunk.toString('latin1');
      seen.push(text);
      if (text.includes('AUTH')) sock.write('+OK\r\n');
      if (text.includes('PING')) sock.write('+PONG\r\n');
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as { port: number }).port, seen };
}

describe('Redis over TLS for rediss:// (DEP-01)', () => {
  it('turns TLS on for rediss:// only, and decodes credentials', () => {
    expect(redisConnection('redis://cache:6379')).toEqual({ host: 'cache', port: 6379, username: undefined, password: undefined, maxRetriesPerRequest: null });
    expect(redisConnection('rediss://vertex:p%40ss@master.abc.cache.amazonaws.com:6380')).toEqual({
      host: 'master.abc.cache.amazonaws.com',
      port: 6380,
      username: 'vertex',
      password: 'p@ss',
      maxRetriesPerRequest: null,
      tls: { servername: 'master.abc.cache.amazonaws.com' },
    });
  });

  it('readiness PINGs a plain redis:// server', async () => {
    const r = await fakeRedis();
    expect(await checkRedis(`redis://127.0.0.1:${r.port}`)).toBe('ok');
    expect(r.seen.join('')).toContain('PING');
  });

  it('a password-only URL (ElastiCache auth token) authenticates with AUTH <password>, never a made-up user', async () => {
    expect(redisConnection('rediss://:tok3n@cache:6379')).toMatchObject({ username: undefined, password: 'tok3n' });
    const r = await fakeRedis();
    expect(await checkRedis(`redis://:tok3n@127.0.0.1:${r.port}`)).toBe('ok');
    expect(r.seen.join('')).toContain('*2\r\n$4\r\nAUTH\r\n$5\r\ntok3n\r\n');
    const u = await fakeRedis();
    expect(await checkRedis(`redis://vertex:p%40ss@127.0.0.1:${u.port}`)).toBe('ok');
    expect(u.seen.join('')).toContain('*3\r\n$4\r\nAUTH\r\n$6\r\nvertex\r\n$4\r\np@ss\r\n');
  });

  it('readiness uses TLS for rediss://: it never speaks plain RESP, so a plain server is not "ready"', async () => {
    const r = await fakeRedis();
    expect(await checkRedis(`rediss://127.0.0.1:${r.port}`)).toBe('error');
    // What arrived was a TLS ClientHello (record type 0x16), not a RESP command.
    expect(r.seen.join('')).not.toContain('PING');
    expect(r.seen[0]?.charCodeAt(0)).toBe(0x16);
  });
});
