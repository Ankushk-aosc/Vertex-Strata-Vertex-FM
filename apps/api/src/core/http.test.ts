/**
 * HTTP behaviour of the API core without a database: Problem errors (API-ERR-01), request/trace ids,
 * validation, body limits, and log redaction (SEC-14).
 */
import { Body, Controller, Get, Module, Post, Req } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LogCapture } from '../../test/support/log-capture';
import { AppModule } from '../app.module';
import { Public } from '../auth/public.decorator';
import { createApp } from '../bootstrap';
import { AppError } from './errors';
import { ZodPipe } from './validation';

const SECRETS = {
  bearer: 'eyJhbGciOiJSUzI1NiJ9.sentinel-bearer-token',
  password: 'sentinel-Password-123!',
  bankAccountNumber: '062000-12345678',
  refreshToken: 'sentinel-refresh-token',
  clientSecret: 'sentinel-client-secret',
};

const echoSchema = z.object({ name: z.string().min(1), lots: z.number().int().positive() });

// Public: these tests cover error and logging behaviour, not authentication (see test/db/auth.test.ts).
@Public()
@Controller('_test')
class TestController {
  @Get('boom')
  boom(): never {
    // Internal details that must never reach the client.
    throw new Error('connection to db-internal.vertex:5432 failed for user app_user');
  }

  @Get('busy')
  busy(): never {
    throw new AppError(429, 'RATE_LIMITED', { detail: 'Slow down', retryAfter: 7 });
  }

  @Post('echo')
  echo(@Body(new ZodPipe(echoSchema)) body: z.infer<typeof echoSchema>) {
    return body;
  }

  @Post('log')
  log(@Req() req: FastifyRequest, @Body() body: unknown) {
    // A careless developer logging a whole payload: the scrubber must still remove secrets.
    req.log.info({ payload: body, headers: req.headers }, 'payload received');
    return { ok: true };
  }
}

@Module({ imports: [AppModule], controllers: [TestController] })
class TestAppModule {}

const logs = new LogCapture();
let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createApp({ module: TestAppModule, logDestination: logs });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  logs.lines.length = 0;
});

function expectProblem(res: Awaited<ReturnType<NestFastifyApplication['inject']>>, status: number, code: string) {
  expect(res.statusCode).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  const body = res.json();
  expect(body).toMatchObject({ status, code, type: expect.stringMatching(/^https:\/\/errors\.vertex\.local\//) });
  expect(body.traceId).toMatch(/^[0-9a-f]{32}$/);
  expect(JSON.stringify(body)).not.toMatch(/stack|at .*\.ts:\d+|node_modules/);
  return body;
}

describe('API-ERR-01: errors are Problem Details without internals', () => {
  it('turns an unexpected exception into 500 INTERNAL with no stack or internal message', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_test/boom' });
    const body = expectProblem(res, 500, 'INTERNAL');
    expect(res.body).not.toContain('db-internal');
    expect(res.body).not.toContain('app_user');
    expect(body.instance).toBe('/api/v1/_test/boom');
    // ...but the server log keeps the stack for operators.
    expect(logs.text()).toContain('db-internal.vertex');
  });

  it('returns 404 NOT_FOUND as a Problem for unknown routes', async () => {
    expectProblem(await app.inject({ method: 'GET', url: '/api/v1/nope' }), 404, 'NOT_FOUND');
  });

  it('QA-D06: a known path with the wrong method is 405 METHOD_NOT_ALLOWED with Allow, not 404', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/_test/echo' });
    expectProblem(res, 405, 'METHOD_NOT_ALLOWED');
    expect(res.headers.allow).toBe('OPTIONS, POST'); // OPTIONS: CORS preflight answers on every path
    const me = await app.inject({ method: 'DELETE', url: '/api/v1/me' });
    expectProblem(me, 405, 'METHOD_NOT_ALLOWED');
    expect(String(me.headers.allow)).toContain('GET');
    // A path parameter matches one segment: an unknown deeper path is still 404.
    expectProblem(await app.inject({ method: 'DELETE', url: '/api/v1/_test/echo/extra' }), 404, 'NOT_FOUND');
  });

  it('QA-D06: a body that is not JSON is 415 UNSUPPORTED_MEDIA_TYPE before validation; JSON types still work', async () => {
    for (const ct of ['text/plain', 'application/x-www-form-urlencoded', 'text/csv']) {
      const res = await app.inject({ method: 'POST', url: '/api/v1/_test/echo', headers: { 'content-type': ct }, payload: 'name=a&lots=1' });
      expectProblem(res, 415, 'UNSUPPORTED_MEDIA_TYPE');
    }
    const noType = await app.inject({ method: 'POST', url: '/api/v1/_test/echo', payload: Buffer.from('{"name":"a","lots":1}') });
    expectProblem(noType, 415, 'UNSUPPORTED_MEDIA_TYPE');
    const json = await app.inject({ method: 'POST', url: '/api/v1/_test/echo', headers: { 'content-type': 'application/json; charset=utf-8' }, payload: JSON.stringify({ name: 'a', lots: 1 }) });
    expect(json.statusCode, json.body).toBe(201);
    // No body at all is not a media-type problem (the route's own validation answers).
    expectProblem(await app.inject({ method: 'POST', url: '/api/v1/_test/echo' }), 422, 'VALIDATION_FAILED');
  });

  it('returns 400 MALFORMED_REQUEST for unparseable JSON', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/_test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"name": ',
    });
    expectProblem(res, 400, 'MALFORMED_REQUEST');
  });

  it('returns 413 PAYLOAD_TOO_LARGE for a JSON body over 1 MB', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/_test/echo',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'x'.repeat(1_100_000), lots: 1 }),
    });
    expectProblem(res, 413, 'PAYLOAD_TOO_LARGE');
  });

  it('returns 422 VALIDATION_FAILED with JSON Pointer field errors', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/_test/echo', payload: { lots: -1 } });
    const body = expectProblem(res, 422, 'VALIDATION_FAILED');
    expect(body.errors).toEqual(
      expect.arrayContaining([
        { path: '/name', code: 'REQUIRED', message: 'is required' },
        expect.objectContaining({ path: '/lots', code: 'TOO_SMALL' }),
      ]),
    );
  });

  it('sends Retry-After with RATE_LIMITED', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_test/busy' });
    expectProblem(res, 429, 'RATE_LIMITED');
    expect(res.headers['retry-after']).toBe('7');
  });
});

describe('request and trace ids', () => {
  it('echoes a well-formed X-Request-Id and uses the traceparent trace id in errors', async () => {
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/_test/boom',
      headers: { 'x-request-id': 'req-abc.123', traceparent: `00-${traceId}-00f067aa0ba902b7-01` },
    });
    expect(res.headers['x-request-id']).toBe('req-abc.123');
    expect(res.json().traceId).toBe(traceId);
    expect(logs.lines.map((l) => JSON.parse(l)).find((l) => l.msg === 'request completed')).toMatchObject({
      request_id: 'req-abc.123',
      trace_id: traceId,
      status: 500,
      route: '/api/v1/_test/boom',
    });
  });

  it('replaces a malformed X-Request-Id instead of logging it', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'bad id\r\nx' } });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('SEC-14: logs never contain credentials, tokens or bank numbers', () => {
  it('scrubs headers and payload fields at any depth, including in error logs', async () => {
    const payload = {
      email: 'owner@example.com',
      password: SECRETS.password,
      bank: { bankAccountNumber: SECRETS.bankAccountNumber, bsb: '062-000' },
      oauth: [{ refresh_token: SECRETS.refreshToken, client_secret: SECRETS.clientSecret }],
    };
    const headers = { authorization: `Bearer ${SECRETS.bearer}`, cookie: `session=${SECRETS.refreshToken}` };
    await app.inject({ method: 'POST', url: '/api/v1/_test/log', headers, payload });
    await app.inject({ method: 'POST', url: '/api/v1/_test/echo', headers, payload });
    await app.inject({ method: 'GET', url: '/api/v1/_test/boom', headers });

    const text = logs.text();
    expect(text).toContain('payload received');
    expect(text).toContain('[REDACTED]');
    for (const secret of Object.values(SECRETS)) expect(text).not.toContain(secret);
    expect(text).not.toContain('062-000');
    expect(text).not.toContain('12345678');
  });

  it('writes one JSON summary line per request with the documented fields', async () => {
    await app.inject({ method: 'GET', url: '/api/v1/health' });
    const summary = logs.lines.map((l) => JSON.parse(l)).find((l) => l.msg === 'request completed');
    expect(summary).toMatchObject({
      level: 'info',
      service: 'vertex-api',
      route: '/api/v1/health',
      status: 200,
      method: 'GET',
    });
    expect(summary).toHaveProperty('ts');
    expect(summary).toHaveProperty('duration_ms');
    expect(summary).not.toHaveProperty('req');
  });
});
