// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_MESSAGE_CHARS, draftPrompt, draftReply, inboundRoom, isAiUnavailable } from './aiApi';
import { ApiProblemError } from './vertexApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('AI draft reply', () => {
  it('starts a conversation, sends the drafting prompt and returns the model answer', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push([String(url), init]);
      if (calls.length === 1) return new Response(JSON.stringify({ id: 'c1', messages: [] }), { status: 201 });
      return new Response(JSON.stringify({ message: { id: 'm', role: 'assistant', content: 'Dear Claire, …' }, provider: 'bedrock', model: 'm1', fallbackUsed: false }), { status: 201 });
    });
    const r = await draftReply('Can I keep a dog?', 'say yes');
    expect(r.message.content).toBe('Dear Claire, …');
    expect(calls[0][0]).toBe('http://api.test/api/v1/ai/conversations');
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ product: 'strata', context: { purpose: 'draft_reply' } });
    expect(calls[1][0]).toBe('http://api.test/api/v1/ai/conversations/c1/messages');
    const content = JSON.parse(String(calls[1][1]?.body)).content as string;
    expect(content).toContain('Can I keep a dog?');
    expect(content).toContain('say yes');
  });

  it('keeps the prompt within the API limit', () => {
    expect(draftPrompt('x'.repeat(10_000)).length).toBe(MAX_MESSAGE_CHARS);
    expect(inboundRoom('a note')).toBeLessThan(inboundRoom());
  });

  it('recognises AI_UNAVAILABLE', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ code: 'AI_UNAVAILABLE', detail: 'unavailable' }), { status: 503 }));
    const err = await draftReply('hi').catch((e) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect(isAiUnavailable(err)).toBe(true);
    expect(isAiUnavailable(new ApiProblemError(400, {}))).toBe(false);
  });
});
