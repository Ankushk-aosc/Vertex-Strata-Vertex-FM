import { ProviderError } from './provider-error';
import type { ChatMessage, ProviderReply } from './ai.gateway';

export const AI_CAPABILITIES = ['text_generation', 'streaming', 'tool_calling', 'structured_output', 'embedding'] as const;
export type AiCapability = (typeof AI_CAPABILITIES)[number];
export const AI_PROVIDERS = ['mock', 'anthropic', 'openai', 'gemini', 'groq'] as const;
/** Provider identifiers are registry-owned. Database rows deliberately do not use a fixed SQL enum. */
export type AiProvider = string;

export interface ResolvedCredential {
  provider: AiProvider;
  model: string;
  apiKey?: string;
}

export interface ProviderAdapter {
  readonly provider: AiProvider;
  readonly capabilities: readonly AiCapability[];
  complete?(credential: ResolvedCredential, system: string, messages: ChatMessage[]): Promise<ProviderReply>;
  embed?(credential: ResolvedCredential, input: string[], dimensions?: number): Promise<number[][]>;
  verify(credential: ResolvedCredential): Promise<void>;
}

const timeout = 20_000;
async function request(url: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new ProviderError(timedOut ? 'timeout' : 'unavailable', timedOut ? 'provider timed out' : 'provider unreachable');
  }
  if (!response.ok) throw new ProviderError('http_error', `provider HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new ProviderError('malformed', 'provider response is not JSON');
  }
}

function textReply(body: unknown, model: string): ProviderReply {
  const value = body as { model?: unknown; content?: Array<{ type?: unknown; text?: unknown }>; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
  const text = Array.isArray(value.content) ? value.content.filter((item) => item.type === 'text' && typeof item.text === 'string').map((item) => item.text as string).join('') : '';
  if (!text) throw new ProviderError('malformed', 'provider response has no text');
  return { text, model: typeof value.model === 'string' ? value.model : model, inputTokens: Number(value.usage?.input_tokens ?? 0), outputTokens: Number(value.usage?.output_tokens ?? 0) };
}

/** Registry keeps provider protocol details outside AI features. Live external use is gated by ProviderResolver. */
class AnthropicAdapter implements ProviderAdapter {
  readonly provider = 'anthropic' as const;
  readonly capabilities = ['text_generation', 'streaming', 'tool_calling', 'structured_output'] as const;
  async complete(credential: ResolvedCredential, system: string, messages: ChatMessage[]) {
    const body = await request('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': credential.apiKey ?? '' }, body: JSON.stringify({ model: credential.model, max_tokens: 1024, system, messages }) });
    return textReply(body, credential.model);
  }
  async verify(credential: ResolvedCredential) { await this.complete(credential, 'Reply with OK.', [{ role: 'user', content: 'OK' }]); }
}

class OpenAiCompatibleAdapter implements ProviderAdapter {
  constructor(readonly provider: AiProvider, private readonly baseUrl: string) {}
  get capabilities(): readonly AiCapability[] {
    const text = ['text_generation', 'streaming', 'tool_calling', 'structured_output'] as const;
    return this.provider === 'openai' ? [...text, 'embedding'] : text;
  }
  async complete(credential: ResolvedCredential, system: string, messages: ChatMessage[]) {
    const body = await request(`${this.baseUrl}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${credential.apiKey ?? ''}` }, body: JSON.stringify({ model: credential.model, messages: [{ role: 'system', content: system }, ...messages] }) });
    const value = body as { model?: string; choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const text = value.choices?.[0]?.message?.content;
    if (!text) throw new ProviderError('malformed', 'provider response has no text');
    return { text, model: value.model ?? credential.model, inputTokens: value.usage?.prompt_tokens ?? 0, outputTokens: value.usage?.completion_tokens ?? 0 };
  }
  async embed(credential: ResolvedCredential, input: string[], dimensions?: number) {
    if (this.provider !== 'openai') throw new ProviderError('unavailable', 'Provider does not support embeddings');
    if (!input.length) return [];
    const body = await request(`${this.baseUrl}/embeddings`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${credential.apiKey ?? ''}` }, body: JSON.stringify({ model: credential.model, input, dimensions, encoding_format: 'float' }) });
    const data = (body as { data?: Array<{ index: number; embedding: number[] }> })?.data;
    if (!Array.isArray(data) || data.length !== input.length) throw new ProviderError('malformed', 'provider returned an unexpected number of embeddings');
    return [...data].sort((a, b) => a.index - b.index).map((item, index) => {
      if (item.index !== index || !Array.isArray(item.embedding) || !item.embedding.every(Number.isFinite)) {
        throw new ProviderError('malformed', 'provider returned an invalid embedding');
      }
      return item.embedding;
    });
  }
  async verify(credential: ResolvedCredential) { await this.complete(credential, 'Reply with OK.', [{ role: 'user', content: 'OK' }]); }
}

class GeminiAdapter implements ProviderAdapter {
  readonly provider = 'gemini' as const;
  readonly capabilities = ['text_generation', 'streaming', 'tool_calling', 'structured_output', 'embedding'] as const;
  private url(credential: ResolvedCredential, action: string) { return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(credential.model)}:${action}`; }
  async complete(credential: ResolvedCredential, system: string, messages: ChatMessage[]) {
    const body = await request(this.url(credential, 'generateContent'), { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': credential.apiKey ?? '' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: messages.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] })) }) });
    const value = body as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
    const text = value.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
    if (!text) throw new ProviderError('malformed', 'provider response has no text');
    return { text, model: credential.model, inputTokens: value.usageMetadata?.promptTokenCount ?? 0, outputTokens: value.usageMetadata?.candidatesTokenCount ?? 0 };
  }
  async verify(credential: ResolvedCredential) { await this.complete(credential, 'Reply with OK.', [{ role: 'user', content: 'OK' }]); }
}

class MockAdapter implements ProviderAdapter {
  readonly provider = 'mock' as const;
  readonly capabilities = ['text_generation', 'streaming', 'tool_calling', 'structured_output', 'embedding'] as const;
  async verify(): Promise<void> {}
}

export const providerRegistry = new Map<AiProvider, ProviderAdapter>();
export function registerProvider(adapter: ProviderAdapter) {
  if (providerRegistry.has(adapter.provider)) throw new Error(`AI provider ${adapter.provider} is already registered`);
  providerRegistry.set(adapter.provider, adapter);
}
for (const adapter of [new MockAdapter(), new AnthropicAdapter(), new OpenAiCompatibleAdapter('openai', 'https://api.openai.com/v1'), new GeminiAdapter(), new OpenAiCompatibleAdapter('groq', 'https://api.groq.com/openai/v1')]) registerProvider(adapter);
export const providerFor = (provider: string): ProviderAdapter | undefined => providerRegistry.get(provider);
export const supportedProviders = () => [...providerRegistry.values()].map(({ provider, capabilities }) => ({ provider, capabilities }));
