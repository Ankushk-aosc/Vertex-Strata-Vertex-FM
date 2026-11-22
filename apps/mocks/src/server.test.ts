import { afterAll, describe, expect, it } from 'vitest';
import { MOCK_PROVIDERS, buildServer } from './server';

describe('mocks server', () => {
  const app = buildServer();
  afterAll(() => app.close());

  it('reports health and the provider list', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', providers: [...MOCK_PROVIDERS] });
  });

  it.each(MOCK_PROVIDERS)('%s stub answers 501 until VX-062', async (provider) => {
    const res = await app.inject({ method: 'POST', url: `/${provider}/anything` });
    expect(res.statusCode).toBe(501);
    expect(res.json().detail).toContain('VX-062');
  });
});
