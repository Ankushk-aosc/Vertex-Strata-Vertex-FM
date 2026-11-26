import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AiGateway, MessagesApiProvider } from '../../src/ai/ai.gateway';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let credentialId: string;

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, tenant = 0) =>
  h.call(method, path, { role: 'tenant_admin', tenant, body });

beforeAll(async () => { h = await startHarness({ tenants: 2 }); });
afterAll(async () => h?.close());

describe('central AI provider configuration', () => {
  it('lists the registry without requiring a schema migration to add compatible provider adapters', async () => {
    const response = await call('GET', '/ai/providers');
    expect(response.statusCode).toBe(200);
    expect(response.json().providers).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'mock' }), expect.objectContaining({ provider: 'anthropic' }),
      expect.objectContaining({ provider: 'openai' }), expect.objectContaining({ provider: 'gemini' }),
      expect.objectContaining({ provider: 'groq' }),
    ]));
    expect(response.json().externalProvidersEnabled).toBe(false);
  });

  it('encrypts a credential, redacts it from APIs and audit, and supports rotation without changing model references', async () => {
    const created = await call('POST', '/ai/credentials', { provider: 'openai', name: 'Primary OpenAI', apiKey: 'sk-test-top-secret' });
    expect(created.statusCode).toBe(201);
    credentialId = created.json().id;
    expect(JSON.stringify(created.json())).not.toContain('sk-test-top-secret');

    const first = await asTenant(h.db, h.tenants[0]!, 'SELECT api_key_enc FROM ai.provider_credentials WHERE id = $1', [credentialId]);
    expect(Buffer.from(first.rows[0].api_key_enc).includes(Buffer.from('sk-test-top-secret'))).toBe(false);

    const model = await call('POST', '/ai/models', { credentialId, provider: 'openai', model: 'text-embedding-3-large', capabilities: ['embedding'], embeddingDimension: 1024 });
    expect(model.statusCode).toBe(201);
    expect(model.json()).toMatchObject({ credentialId, provider: 'openai', approved: false });

    const rotated = await call('POST', `/ai/credentials/${credentialId}/rotate`, { apiKey: 'sk-rotated-secret' });
    expect(rotated.statusCode).toBe(201);
    const second = await asTenant(h.db, h.tenants[0]!, 'SELECT api_key_enc FROM ai.provider_credentials WHERE id = $1', [credentialId]);
    expect(Buffer.from(second.rows[0].api_key_enc).equals(Buffer.from(first.rows[0].api_key_enc))).toBe(false);
    const retained = await asTenant(h.db, h.tenants[0]!, 'SELECT credential_id FROM ai.model_configs WHERE id = $1', [model.json().id]);
    expect(retained.rows[0].credential_id).toBe(credentialId);

    const listed = await call('GET', '/ai/credentials');
    expect(JSON.stringify(listed.json())).not.toContain('sk-rotated-secret');
    const audit = await asTenant(h.db, h.tenants[0]!, "SELECT after FROM platform.audit_events WHERE entity_id = $1 AND action = 'ai.credential.rotate'", [credentialId]);
    expect(JSON.stringify(audit.rows[0].after)).not.toContain('sk-rotated-secret');
  });

  it('reuses credentials across compatible models and rejects cross-tenant credential references', async () => {
    const second = await call('POST', '/ai/models', { credentialId, provider: 'openai', model: 'gpt-4.1-mini', capabilities: ['text_generation', 'tool_calling'] });
    expect(second.statusCode).toBe(201);
    expect(second.json().credentialId).toBe(credentialId);

    const other = await call('POST', '/ai/models', { credentialId, provider: 'openai', model: 'gpt-4.1-mini', capabilities: ['text_generation'] }, 1);
    expect(other.statusCode).toBe(404);
  });

  it('keeps external models inactive pending D-15 and keeps mock configuration operational', async () => {
    const external = await call('POST', '/ai/models', { credentialId, provider: 'openai', model: 'gpt-4.1', capabilities: ['text_generation'], enabled: true });
    expect(external.statusCode).toBe(201);
    expect((await call('PATCH', `/ai/models/${external.json().id}`, { approved: true })).statusCode).toBe(409);

    expect((await call('POST', '/ai/credentials/' + credentialId + '/verify?modelId=' + external.json().id)).statusCode).toBe(409);
    const mock = await call('POST', '/ai/models', { provider: 'mock', model: 'mock', capabilities: ['text_generation', 'embedding'], embeddingDimension: 1024, enabled: true });
    expect(mock.statusCode).toBe(201);
    const settings = await call('PATCH', '/ai/settings', { aiEnabled: true, defaultLlmModelId: mock.json().id, defaultEmbeddingModelId: mock.json().id });
    expect(settings.statusCode).toBe(200);
    expect(settings.json()).toMatchObject({ aiEnabled: true, defaultLlmModelId: mock.json().id });

    const gateway = h.app.get(AiGateway);
    const original = gateway.providers;
    const provider = new MessagesApiProvider('mock', 'http://127.0.0.1:4010', 'mock');
    const completion = vi.spyOn(provider, 'complete').mockResolvedValue({
      text: 'Tenant-configured mock reply', model: 'mock', inputTokens: 3, outputTokens: 2,
    });
    gateway.providers = [provider];
    try {
      const conversation = await h.call('POST', '/ai/conversations', { role: 'strata_manager', body: { product: 'strata' } });
      expect(conversation.statusCode).toBe(201);
      const path = '/ai/conversations/' + conversation.json().id + '/messages';
      const reply = await h.call('POST', path, { role: 'strata_manager', body: { content: 'Hello' } });
      expect(reply.statusCode).toBe(201);
      expect(reply.json()).toMatchObject({ provider: 'mock', message: { content: 'Tenant-configured mock reply' } });
      expect(completion).toHaveBeenCalledOnce();
      expect((await call('PATCH', '/ai/settings', { aiEnabled: false })).statusCode).toBe(200);
      expect((await h.call('POST', path, { role: 'strata_manager', body: { content: 'Hello' } })).statusCode).toBe(403);
      expect(completion).toHaveBeenCalledOnce();
    } finally {
      gateway.providers = original;
    }
  });

  it('does not expose another tenant configuration through IDs', async () => {
    expect((await call('POST', `/ai/credentials/${credentialId}/rotate`, { apiKey: `sk-${randomUUID()}` }, 1)).statusCode).toBe(404);
    expect((await call('GET', '/ai/credentials', undefined, 1)).json().items).toEqual([]);
  });
  it('disables a referenced credential and keeps it disabled after rotation', async () => {
    const path = '/ai/credentials/' + credentialId;
    expect((await call('POST', path + '/disable', undefined, 1)).statusCode).toBe(404);
    const disabled = await call('POST', path + '/disable');
    expect(disabled.statusCode).toBe(201);
    expect(disabled.json()).toMatchObject({ id: credentialId, status: 'disabled' });
    const rotated = await call('POST', path + '/rotate', { apiKey: 'stub-rotated-disabled' });
    expect(rotated.statusCode).toBe(201);
    expect(rotated.json()).toMatchObject({ id: credentialId, status: 'disabled' });
    expect(rotated.body).not.toContain('stub-rotated-disabled');
  });
});
