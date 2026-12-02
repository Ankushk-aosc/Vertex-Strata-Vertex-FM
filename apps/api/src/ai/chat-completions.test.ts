import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatCompletionsProvider, ProviderError } from './ai.gateway';

afterEach(() => vi.restoreAllMocks());

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('ChatCompletionsProvider (Groq, OpenAI-compatible)', () => {
  it('posts the system prompt and the turns with a Bearer key, and reads the text and usage', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({ model: 'llama-3.3-70b-versatile', choices: [{ message: { role: 'assistant', content: 'OK' } }], usage: { prompt_tokens: 12, completion_tokens: 1 } }));
    const p = new ChatCompletionsProvider('groq', 'https://api.groq.test/openai/v1/', 'llama-3.3-70b-versatile', 'key-123', 5_000);
    const r = await p.complete('be brief', [{ role: 'user', content: 'hi' }]);
    expect(r).toEqual({ text: 'OK', model: 'llama-3.3-70b-versatile', inputTokens: 12, outputTokens: 1 });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.groq.test/openai/v1/chat/completions');
    expect((init?.headers as Record<string, string>).authorization).toBe('Bearer key-123');
    expect(JSON.parse(String(init?.body))).toEqual({ model: 'llama-3.3-70b-versatile', max_tokens: 1024, messages: [{ role: 'system', content: 'be brief' }, { role: 'user', content: 'hi' }] });
  });

  it('turns an HTTP error, a malformed body and an empty answer into ProviderError (never an invented answer)', async () => {
    const p = new ChatCompletionsProvider('groq', 'https://api.groq.test/openai/v1', 'm', 'k');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({ error: 'bad key' }, 401));
    await expect(p.complete('s', [])).rejects.toMatchObject({ reason: 'http_error' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('not json', { status: 200 }));
    await expect(p.complete('s', [])).rejects.toMatchObject({ reason: 'malformed' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({ choices: [{ message: { content: '' } }] }));
    await expect(p.complete('s', [])).rejects.toBeInstanceOf(ProviderError);
  });

  it('reports an unreachable host and a timeout', async () => {
    const p = new ChatCompletionsProvider('groq', 'https://api.groq.test/openai/v1', 'm', 'k');
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(p.complete('s', [])).rejects.toMatchObject({ reason: 'unavailable' });
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeout);
    await expect(p.complete('s', [])).rejects.toMatchObject({ reason: 'timeout' });
  });
});
