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
    // One request was already made above from default IP 127.0.0.1, so use a dedicated X-Forwarded-For IP
    const headers = { 'x-forwarded-for': '198.51.100.77' };
    for (let i = 0; i < 200; i++) {
      const r = await app.inject({ method: 'GET', url: '/api/v1/health', headers });
      expect(r.statusCode).toBe(200);
    }
    const over = await app.inject({ method: 'GET', url: '/api/v1/health', headers });
    expect(over.statusCode).toBe(429);
    expect(Number(over.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(over.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(over.json()).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });
});
