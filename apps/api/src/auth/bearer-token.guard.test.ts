/**
 * QA-D02: POST /identity/api-clients/verify answered an anonymous call with an invalid body with 422 and the field
 * rules (the body pipe ran before the handler's token check). Now the token is checked first: 401 whatever the body.
 * Valid and wrong tokens are covered by test/db/identity-tenancy.test.ts.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LogCapture } from '../../test/support/log-capture';
import { createApp } from '../bootstrap';

describe('QA-D02: api-clients/verify authenticates before it validates the body', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createApp({ logDestination: new LogCapture() });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => app?.close());

  const verify = (body: unknown, authorization?: string) =>
    app.inject({ method: 'POST', url: '/api/v1/identity/api-clients/verify', headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) }, payload: JSON.stringify(body) });

  it.each([
    ['an empty body', {}],
    ['wrong field types', { apiClientId: 42, code: false }],
    ['a valid-looking body', { apiClientId: '00000000-0000-4000-8000-000000000000', code: 'vxc_x' }],
  ])('no token, %s: 401, and the body rules are not revealed', async (_name, body) => {
    const res = await verify(body);
    expect(res.statusCode, res.body).toBe(401);
    expect(res.json().code).not.toBe('VALIDATION_FAILED');
    expect(res.body).not.toMatch(/apiClientId|"errors"/);
  });

  it('a malformed Authorization header with an empty body: 401', async () => {
    for (const header of ['Basic abc', 'Bearer', 'Bearer  ']) {
      const res = await verify({}, header);
      expect(res.statusCode, `${header}: ${res.body}`).toBe(401);
    }
  });
});
