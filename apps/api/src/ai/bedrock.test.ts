import type { ConverseCommandInput, ConverseCommandOutput } from '@aws-sdk/client-bedrock-runtime';
import { describe, expect, it, vi } from 'vitest';
import { BedrockProvider, ProviderError } from './ai.gateway';

const out = (text: string, usage = { inputTokens: 9, outputTokens: 2, totalTokens: 11 }) =>
  ({ output: { message: { role: 'assistant', content: text ? [{ text }] : [] } }, usage, stopReason: 'end_turn', metrics: { latencyMs: 1 }, $metadata: {} }) as unknown as ConverseCommandOutput;

const awsError = (name: string, status?: number) => Object.assign(new Error(name), { name, $metadata: status ? { httpStatusCode: status } : {} });

describe('BedrockProvider (Claude on Amazon Bedrock, Converse API)', () => {
  it('sends the system prompt, the turns and the model id, and reads the text and usage', async () => {
    const converse = vi.fn(async (_input: ConverseCommandInput, _signal: AbortSignal) => out('ready'));
    const p = new BedrockProvider('bedrock', 'eu-north-1', 'eu.anthropic.claude-haiku-5-5', 5_000, converse);
    const r = await p.complete('be brief', [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
      { role: 'user', content: 'status?' },
    ]);
    expect(r).toEqual({ text: 'ready', model: 'eu.anthropic.claude-haiku-5-5', inputTokens: 9, outputTokens: 2 });
    expect(converse.mock.calls[0]![0]).toEqual({
      modelId: 'eu.anthropic.claude-haiku-5-5',
      system: [{ text: 'be brief' }],
      messages: [
        { role: 'user', content: [{ text: 'hi' }] },
        { role: 'assistant', content: [{ text: 'hello' }] },
        { role: 'user', content: [{ text: 'status?' }] },
      ],
      inferenceConfig: { maxTokens: 1024 },
    });
    expect(converse.mock.calls[0]![1]).toBeInstanceOf(AbortSignal);
  });

  it('turns a Bedrock error (no model access, throttling) into http_error, never an invented answer', async () => {
    const p = new BedrockProvider('bedrock', 'eu-north-1', 'm', 5_000, async () => {
      throw awsError('AccessDeniedException', 403);
    });
    await expect(p.complete('s', [{ role: 'user', content: 'x' }])).rejects.toMatchObject({ reason: 'http_error' });
    const throttled = new BedrockProvider('bedrock', 'eu-north-1', 'm', 5_000, async () => {
      throw awsError('ThrottlingException', 429);
    });
    await expect(throttled.complete('s', [{ role: 'user', content: 'x' }])).rejects.toBeInstanceOf(ProviderError);
  });

  it('reports a timeout, an unreachable endpoint and an empty answer', async () => {
    const timeout = new BedrockProvider('bedrock', 'eu-north-1', 'm', 5_000, async () => {
      throw awsError('TimeoutError');
    });
    await expect(timeout.complete('s', [])).rejects.toMatchObject({ reason: 'timeout' });
    const down = new BedrockProvider('bedrock', 'eu-north-1', 'm', 5_000, async () => {
      throw new TypeError('fetch failed');
    });
    await expect(down.complete('s', [])).rejects.toMatchObject({ reason: 'unavailable' });
    const empty = new BedrockProvider('bedrock', 'eu-north-1', 'm', 5_000, async () => out(''));
    await expect(empty.complete('s', [])).rejects.toMatchObject({ reason: 'malformed' });
  });
});
