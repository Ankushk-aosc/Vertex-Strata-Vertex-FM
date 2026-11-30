/**
 * SF-11 (BRD 12.4): the API rate limit (API-RL-01, SECURITY_ARCHITECTURE.md "Rate limits per user/IP/client (Redis
 * token bucket)") must hold across API instances. Counted per process, N instances behind a load balancer gave every
 * client N times the budget, and every restart reset it. Needs the compose Redis (REDIS_URL), like /readyz.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../../src/bootstrap';
import { LogCapture } from '../support/log-capture';

function randomIp() {
  const r = (n: number) => Math.floor(Math.random() * n);
  return `198.${18 + r(2)}.${r(256)}.${1 + r(254)}`;
}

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

const health = (app: NestFastifyApplication, remoteAddress: string) => app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress });

describe('SF-11: one rate-limit budget across API instances (Redis)', () => {
  const apps: NestFastifyApplication[] = [];
  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
  });

  it('two instances share a client budget: the limit is not multiplied by the instance count', async () => {
    const a = await appWith({ RATE_LIMIT_MAX: '4', RATE_LIMIT_WINDOW_MS: '10000' });
    const b = await appWith({ RATE_LIMIT_MAX: '4', RATE_LIMIT_WINDOW_MS: '10000' });
    apps.push(a, b);
    const ip = randomIp();
    for (const app of [a, b, a, b]) expect((await health(app, ip)).statusCode).toBe(200);
    const overA = await health(a, ip);
    const overB = await health(b, ip);
    expect(overA.statusCode).toBe(429);
    expect(overB.statusCode).toBe(429);
    expect(Number(overB.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    // Another client is not affected.
    expect((await health(b, randomIp())).statusCode).toBe(200);
  });

  it('a restarted instance does not hand out a fresh budget inside the window', async () => {
    const ip = randomIp();
    const first = await appWith({ RATE_LIMIT_MAX: '3', RATE_LIMIT_WINDOW_MS: '10000' });
    for (let i = 0; i < 3; i++) expect((await health(first, ip)).statusCode).toBe(200);
    await first.close();
    const restarted = await appWith({ RATE_LIMIT_MAX: '3', RATE_LIMIT_WINDOW_MS: '10000' });
    apps.push(restarted);
    expect((await health(restarted, ip)).statusCode).toBe(429);
  });

  it('the shared window expires: the client is allowed again after it', async () => {
    const app = await appWith({ RATE_LIMIT_MAX: '2', RATE_LIMIT_WINDOW_MS: '1000' });
    apps.push(app);
    const ip = randomIp();
    expect((await health(app, ip)).statusCode).toBe(200);
    expect((await health(app, ip)).statusCode).toBe(200);
    expect((await health(app, ip)).statusCode).toBe(429);
    await new Promise((r) => setTimeout(r, 1200));
    expect((await health(app, ip)).statusCode).toBe(200);
  });
});
