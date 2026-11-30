import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../bootstrap';
import { LogCapture } from '../../test/support/log-capture';
import { RateLimiter } from './rate-limit';

describe('RateLimiter (API-RL-01)', () => {
  it('allows 200 requests in 10s, rejects the 201st with retryAfterSeconds, and resets after window', () => {
    const limiter = new RateLimiter(200, 10_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 200; i++) {
      expect(limiter.check('ip:1.2.3.4', t0 + i * 10).allowed).toBe(true);
    }
    const blocked = limiter.check('ip:1.2.3.4', t0 + 2500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // After 10s window elapses, requests are allowed again
    expect(limiter.check('ip:1.2.3.4', t0 + 10_001).allowed).toBe(true);
  });
});

describe('HTTP Security Headers (SEC-15) and 429 Rate Limit (API-RL-01)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createApp({ logDestination: new LogCapture() });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('SEC-15: sets CSP (with frame-ancestors), HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['strict-transport-security']).toMatch(/max-age=31536000/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('QA UISEC-11: API responses are never cached (Cache-Control: no-store), errors included', async () => {
    for (const url of ['/api/v1/health', '/api/v1/me', '/api/v1/no-such-route']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.headers['cache-control'], url).toBe('no-store');
    }
  });

  it('API-RL-01: 200 requests in 10s succeed; 201st returns 429 with Retry-After and Problem body', async () => {
    // One request was already made above from default IP 127.0.0.1, so use a dedicated client address (a fresh one
    // each run: with Redis up the counter is shared and outlives this process for the window).
    const remoteAddress = randomIp();
    for (let i = 0; i < 200; i++) {
      const r = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress });
      expect(r.statusCode).toBe(200);
    }
    const over = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress });
    expect(over.statusCode).toBe(429);
    expect(Number(over.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(over.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(over.json()).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });
});

/** A random address in the 198.18.0.0/15 benchmarking range, so runs never share a rate-limit counter. */
function randomIp() {
  const r = (n: number) => Math.floor(Math.random() * n);
  return `198.${18 + r(2)}.${r(256)}.${1 + r(254)}`;
}

/** Builds an app with the given env overrides (restored afterwards). */
async function appWith(env: Record<string, string>) {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    const app = await createApp({ logDestination: new LogCapture() });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return app;
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

describe('SF-11: the rate limit keys on the real client address', () => {
  const apps: NestFastifyApplication[] = [];
  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
  });

  it('ignores X-Forwarded-For by default: a forged header gets no fresh budget', async () => {
    const app = await appWith({ RATE_LIMIT_MAX: '5' });
    apps.push(app);
    const remoteAddress = randomIp();
    for (let i = 0; i < 5; i++) {
      const r = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress, headers: { 'x-forwarded-for': `198.51.100.${i + 1}` } });
      expect(r.statusCode).toBe(200);
    }
    const over = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress, headers: { 'x-forwarded-for': '198.51.100.99' } });
    expect(over.statusCode).toBe(429);
  });

  it('behind a configured proxy (TRUST_PROXY) keys on the address the proxy saw, not what the client wrote', async () => {
    const proxy = randomIp();
    const app = await appWith({ RATE_LIMIT_MAX: '5', TRUST_PROXY: proxy });
    apps.push(app);
    const client = randomIp();
    // The proxy appends the address it saw; the client controls everything to the left of it.
    for (let i = 0; i < 5; i++) {
      const r = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': `10.9.9.${i}, ${client}` } });
      expect(r.statusCode).toBe(200);
    }
    const over = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': `10.9.9.77, ${client}` } });
    expect(over.statusCode).toBe(429);
    // Another client behind the same proxy has its own budget.
    const other = await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': randomIp() } });
    expect(other.statusCode).toBe(200);
  });

  it('TRUST_PROXY as a hop count (1) keys on the address the nearest proxy appended', async () => {
    const app = await appWith({ RATE_LIMIT_MAX: '3', TRUST_PROXY: '1' });
    apps.push(app);
    const proxy = randomIp();
    const client = randomIp();
    for (let i = 0; i < 3; i++) {
      expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': `10.1.1.${i}, ${client}` } })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': `10.1.1.99, ${client}` } })).statusCode).toBe(429);
    expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: proxy, headers: { 'x-forwarded-for': randomIp() } })).statusCode).toBe(200);
  });

  it('a request that does not come from a configured proxy is keyed on its socket address', async () => {
    const app = await appWith({ RATE_LIMIT_MAX: '3', TRUST_PROXY: '192.0.2.1' });
    apps.push(app);
    const remoteAddress = randomIp();
    for (let i = 0; i < 3; i++) {
      expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress, headers: { 'x-forwarded-for': `198.51.100.${i + 1}` } })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress, headers: { 'x-forwarded-for': '198.51.100.50' } })).statusCode).toBe(429);
  });

  it('keeps limiting (per process) when Redis cannot be reached, without slowing requests', async () => {
    const app = await appWith({ RATE_LIMIT_MAX: '3', REDIS_URL: 'redis://127.0.0.1:1' });
    apps.push(app);
    const remoteAddress = randomIp();
    const started = Date.now();
    for (let i = 0; i < 3; i++) expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress })).statusCode).toBe(429);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
