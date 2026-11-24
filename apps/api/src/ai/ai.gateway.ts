/**
 * AI gateway, provider layer (VX-066 part; ADR-010, docs/09-ai). Every provider speaks the Anthropic Messages API:
 *   - "anthropic": the real API at AI_PROVIDER_URL, used only when ANTHROPIC_API_KEY is set. BLOCKED for the POC:
 *     no key / provider approval yet (decision D-15), so this path is not exercised against the real service;
 *   - "mock": apps/mocks POST /llm/v1/messages (scripted replies), the fallback when AI_FALLBACK_URL is set (default
 *     locally; must be set explicitly in production).
 * Each call has a timeout; a non-2xx, a timeout, an unreachable host or a malformed body moves to the next provider.
 * When every provider fails the caller gets 503 AI_UNAVAILABLE — never an invented answer.
 * Not built yet (remaining VX-066): read tools over the service layer, action proposals + confirm (ADR-011), budgets.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { type Tx, currentContext } from '../core/request-context';
import { ChangeRecorder } from '../events/outbox.service';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProviderReply {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export class ProviderError extends Error {
  constructor(
    readonly reason: 'unavailable' | 'timeout' | 'http_error' | 'malformed',
    message: string,
  ) {
    super(message);
  }
}

export class MessagesApiProvider {
  constructor(
    readonly name: string,
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey?: string,
    private readonly timeoutMs = 20_000,
  ) {}

  async complete(system: string, messages: ChatMessage[]): Promise<ProviderReply> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...(this.apiKey ? { 'x-api-key': this.apiKey } : {}) },
        body: JSON.stringify({ model: this.model, max_tokens: 1024, system, messages }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw new ProviderError(timedOut ? 'timeout' : 'unavailable', `${this.name}: ${timedOut ? 'timed out' : 'unreachable'}`);
    }
    if (!res.ok) throw new ProviderError('http_error', `${this.name}: HTTP ${res.status}`);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new ProviderError('malformed', `${this.name}: response is not JSON`);
    }
    const b = body as { model?: unknown; content?: Array<{ type?: unknown; text?: unknown }>; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
    const text = Array.isArray(b.content) ? b.content.filter((c) => c?.type === 'text' && typeof c.text === 'string').map((c) => c.text as string).join('') : '';
    if (!text) throw new ProviderError('malformed', `${this.name}: no text content in the response`);
    return { text, model: typeof b.model === 'string' ? b.model : this.model, inputTokens: Number(b.usage?.input_tokens ?? 0), outputTokens: Number(b.usage?.output_tokens ?? 0) };
  }
}

export const SYSTEM_PROMPT =
  'You are the Vertex assistant for strata and facilities staff. Answer briefly. If you are not sure, say so. You cannot change data; you may only suggest next steps.';

@Injectable()
export class AiGateway {
  private readonly log = new Logger('AiGateway');
  /** Ordered provider chain (built from config; tests may replace it). */
  providers: MessagesApiProvider[];

  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.providers = [];
    if (config.ANTHROPIC_API_KEY) this.providers.push(new MessagesApiProvider('anthropic', config.AI_PROVIDER_URL, config.AI_MODEL_MAIN, config.ANTHROPIC_API_KEY, config.AI_TIMEOUT_MS));
    if (config.AI_FALLBACK_URL) this.providers.push(new MessagesApiProvider('mock', config.AI_FALLBACK_URL, 'mock', undefined, config.AI_TIMEOUT_MS));
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private me() {
    const p = currentContext()?.principal;
    if (!p?.actorId) throw Errors.unauthenticated();
    return p;
  }

  async createConversation(input: { product?: 'strata' | 'fm'; context?: Record<string, unknown> }) {
    const id = randomUUID();
    await this.tx.insertInto('ai.conversations').values({ id, tenant_id: this.tenantTx.currentTenantId(), user_id: this.me().actorId, product: input.product ?? null, context: JSON.stringify(input.context ?? {}) }).execute();
    return { id, product: input.product ?? null, messages: [] };
  }

  /** The caller's own conversation (404 for anyone else's). */
  private async conversation(id: string) {
    const c = await this.tx.selectFrom('ai.conversations').selectAll().where('id', '=', id).where('user_id', '=', this.me().actorId).executeTakeFirst();
    if (!c) throw Errors.notFound();
    return c;
  }

  async messages(id: string) {
    await this.conversation(id);
    const rows = await this.tx.selectFrom('ai.messages').select(['id', 'role', 'content', 'model', 'created_at']).where('conversation_id', '=', id).orderBy('created_at').orderBy('id').execute();
    return { id, messages: rows.map((r) => ({ id: r.id, role: r.role, content: r.content, model: r.model, createdAt: r.created_at })) };
  }

  /** After a failed send (whose transaction rolled back): keeps the user's turn and records the outage. */
  async saveUserTurn(conversationId: string, content: string, attempts: unknown) {
    await this.conversation(conversationId);
    await this.tx.insertInto('ai.messages').values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), conversation_id: conversationId, role: 'user', content }).execute();
    await this.changes.record(this.tx, { action: 'ai.unavailable', entityType: 'ai_conversation', entityId: conversationId, after: { attempts } }, { type: 'ai.unavailable', subject: { type: 'ai_conversation', id: conversationId }, data: { conversationId, attempts } });
  }

  /** Sends the user's message through the provider chain; records both turns and every attempt. */
  async send(conversationId: string, content: string) {
    await this.conversation(conversationId);
    const tenantId = this.tenantTx.currentTenantId();
    const history = (await this.tx.selectFrom('ai.messages').select(['role', 'content']).where('conversation_id', '=', conversationId).where('role', 'in', ['user', 'assistant']).orderBy('created_at').orderBy('id').execute()) as ChatMessage[];
    const userMsgId = randomUUID();
    await this.tx.insertInto('ai.messages').values({ id: userMsgId, tenant_id: tenantId, conversation_id: conversationId, role: 'user', content }).execute();
    const messages = [...history.slice(-20), { role: 'user' as const, content }];
    const attempts: Array<{ provider: string; outcome: string }> = [];
    if (!this.providers.length) attempts.push({ provider: 'none', outcome: 'not_configured' });
    for (const provider of this.providers) {
      try {
        const reply = await provider.complete(SYSTEM_PROMPT, messages);
        attempts.push({ provider: provider.name, outcome: 'ok' });
        const id = randomUUID();
        await this.tx.insertInto('ai.messages').values({ id, tenant_id: tenantId, conversation_id: conversationId, role: 'assistant', content: reply.text, model: reply.model, input_tokens: reply.inputTokens, output_tokens: reply.outputTokens }).execute();
        const fallbackUsed = attempts.length > 1;
        await this.changes.record(this.tx, { action: 'ai.reply', entityType: 'ai_conversation', entityId: conversationId, after: { provider: provider.name, model: reply.model, fallbackUsed } }, { type: 'ai.reply', subject: { type: 'ai_conversation', id: conversationId }, data: { conversationId, provider: provider.name, attempts } });
        return { message: { id, role: 'assistant' as const, content: reply.text }, provider: provider.name, model: reply.model, fallbackUsed, attempts };
      } catch (e) {
        const reason = e instanceof ProviderError ? e.reason : 'error';
        attempts.push({ provider: provider.name, outcome: reason });
        this.log.warn(`provider ${provider.name} failed (${reason}); ${this.providers.indexOf(provider) < this.providers.length - 1 ? 'falling back' : 'no fallback left'}`);
      }
    }
    throw new AppError(503, 'AI_UNAVAILABLE', { detail: 'The assistant is unavailable right now. Your message was saved; try again shortly.', extensions: { attempts } });
  }
}
