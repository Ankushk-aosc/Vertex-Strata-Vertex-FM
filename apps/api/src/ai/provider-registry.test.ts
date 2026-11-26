import { describe, expect, it, vi } from 'vitest';
import { providerFor, registerProvider, supportedProviders, type ProviderAdapter } from './provider-registry';

describe('provider registry', () => {
  it('registers a compatible provider without changing AI consumers or the database schema', () => {
    const provider = `test-${Date.now()}`;
    const adapter: ProviderAdapter = { provider, capabilities: ['text_generation'], verify: async () => undefined };
    registerProvider(adapter);
    expect(supportedProviders()).toContainEqual({ provider, capabilities: ['text_generation'] });
  });

  it('passes the Gemini key in a header and prevents redirects', async () => {
    const fetchStub = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'OK' }] } }],
    })));
    try {
      const adapter = providerFor('gemini')!;
      const result = await adapter.complete!({ provider: 'gemini', model: 'stub-model', apiKey: 'stub-key' }, 'Reply OK', [{ role: 'user', content: 'OK' }]);
      expect(result.text).toBe('OK');
      expect(fetchStub).toHaveBeenCalledOnce();
      const [url, options] = fetchStub.mock.calls[0]!;
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/stub-model:generateContent');
      expect(options).toMatchObject({ redirect: 'error', headers: { 'x-goog-api-key': 'stub-key' } });
    } finally {
      fetchStub.mockRestore();
    }
  });

  it.each([
    ['openai', 'https://api.openai.com/v1/chat/completions'],
    ['groq', 'https://api.groq.com/openai/v1/chat/completions'],
  ])('normalizes %s Chat Completions output and usage', async (provider, url) => {
    const fetchStub = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      model: 'stub-model', choices: [{ message: { content: 'OK' } }],
      usage: { prompt_tokens: 4, completion_tokens: 2 },
    })));
    try {
      const result = await providerFor(provider)!.complete!({ provider, model: 'stub-model', apiKey: 'stub-key' }, 'Reply OK', [{ role: 'user', content: 'OK' }]);
      expect(result).toEqual({ text: 'OK', model: 'stub-model', inputTokens: 4, outputTokens: 2 });
      expect(fetchStub).toHaveBeenCalledWith(url, expect.objectContaining({
        redirect: 'error', headers: expect.objectContaining({ authorization: 'Bearer stub-key' }),
      }));
    } finally {
      fetchStub.mockRestore();
    }
  });

  it('normalizes Anthropic Messages output and usage', async () => {
    const fetchStub = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      model: 'stub-model', content: [{ type: 'text', text: 'OK' }],
      usage: { input_tokens: 4, output_tokens: 2 },
    })));
    try {
      const result = await providerFor('anthropic')!.complete!({ provider: 'anthropic', model: 'stub-model', apiKey: 'stub-key' }, 'Reply OK', [{ role: 'user', content: 'OK' }]);
      expect(result).toEqual({ text: 'OK', model: 'stub-model', inputTokens: 4, outputTokens: 2 });
      expect(fetchStub).toHaveBeenCalledWith('https://api.anthropic.com/v1/messages', expect.objectContaining({
        redirect: 'error', headers: expect.objectContaining({ 'x-api-key': 'stub-key' }),
      }));
    } finally {
      fetchStub.mockRestore();
    }
  });

  it('requests the OpenAI embedding dimension and restores input order from response indexes', async () => {
    const fetchStub = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      data: [{ index: 1, embedding: [3, 4] }, { index: 0, embedding: [1, 2] }],
    })));
    try {
      const adapter = providerFor('openai')!;
      const vectors = await adapter.embed!({ provider: 'openai', model: 'stub-model', apiKey: 'stub-key' }, ['first', 'second'], 2);
      expect(vectors).toEqual([[1, 2], [3, 4]]);
      const [url, options] = fetchStub.mock.calls[0]!;
      expect(url).toBe('https://api.openai.com/v1/embeddings');
      expect(JSON.parse(String(options?.body))).toEqual({ model: 'stub-model', input: ['first', 'second'], dimensions: 2, encoding_format: 'float' });
    } finally {
      fetchStub.mockRestore();
    }
  });
});
