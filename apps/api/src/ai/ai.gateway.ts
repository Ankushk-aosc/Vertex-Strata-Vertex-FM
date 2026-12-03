/**
 * AI gateway, provider layer (VX-066 part; ADR-010, docs/09-ai). Providers, tried in this order:
 *   - "anthropic": the real API at AI_PROVIDER_URL, used only when ANTHROPIC_API_KEY is set. BLOCKED for the POC:
 *     no key / provider approval yet (decision D-15), so this path is not exercised against the real service;
 *   - "bedrock": Claude on Amazon Bedrock (Converse API) with the default AWS credential chain (the server's IAM
 *     role), used only when AI_BEDROCK_MODEL is set (AI-02, 2026-12-03);
 *   - "groq": OpenAI-compatible chat completions at GROQ_API_URL, used only when GROQ_API_KEY is set (chosen by the
 *     product owner for the demo on 2026-12-02, D-15);
 *   - "mock": apps/mocks POST /llm/v1/messages (scripted replies), the fallback when AI_FALLBACK_URL is set (default
 *     locally; must be set explicitly in production).
 * Each call has a timeout; a non-2xx, a timeout, an unreachable host or a malformed body moves to the next provider.
 * When every provider fails the caller gets 503 AI_UNAVAILABLE — never an invented answer.
 * Not built yet (remaining VX-066): read tools over the service layer, action proposals + confirm (ADR-011), budgets.
 */
import { randomUUID } from 'node:crypto';
import { BedrockRuntimeClient, ConverseCommand, type ConverseCommandInput, type ConverseCommandOutput } from '@aws-sdk/client-bedrock-runtime';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { can } from '../auth/rbac/rbac';
import { scopeOf, scopeWhere } from '../auth/rbac/scope';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { type Tx, currentContext } from '../core/request-context';
import { ChangeRecorder } from '../events/outbox.service';
import { WorkOrdersService } from '../fm/work/work-orders.service';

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

export class MessagesApiProvider implements LlmProvider {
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

/** A model provider in the chain. */
export interface LlmProvider {
  readonly name: string;
  complete(system: string, messages: ChatMessage[]): Promise<ProviderReply>;
}

/**
 * OpenAI-compatible chat completions (Groq: POST {baseUrl}/chat/completions with a Bearer key). The system prompt is
 * the first message. Same failure rules as MessagesApiProvider: any non-2xx, timeout, unreachable host or malformed
 * body is a ProviderError, so the chain moves on and never invents an answer.
 */
export class ChatCompletionsProvider implements LlmProvider {
  constructor(
    readonly name: string,
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey: string,
    private readonly timeoutMs = 20_000,
  ) {}

  async complete(system: string, messages: ChatMessage[]): Promise<ProviderReply> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ model: this.model, max_tokens: 1024, messages: [{ role: 'system', content: system }, ...messages] }),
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
    const b = body as { model?: unknown; choices?: Array<{ message?: { content?: unknown } }>; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
    const text = b.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text) throw new ProviderError('malformed', `${this.name}: no text content in the response`);
    return { text, model: typeof b.model === 'string' ? b.model : this.model, inputTokens: Number(b.usage?.prompt_tokens ?? 0), outputTokens: Number(b.usage?.completion_tokens ?? 0) };
  }
}

/** The one Bedrock call the provider makes (lets tests stand in for the AWS client). */
export type BedrockConverse = (input: ConverseCommandInput, signal: AbortSignal) => Promise<ConverseCommandOutput>;

/**
 * AI-02: Claude on Amazon Bedrock (Converse API). Credentials come from the default AWS provider chain — on the
 * server, the EC2 instance role — so no API key is stored. Same failure rules as the other providers: a Bedrock
 * error (no model access, throttling, validation), a timeout, an unreachable endpoint or an empty answer is a
 * ProviderError, so the chain moves on and never invents an answer.
 */
export class BedrockProvider implements LlmProvider {
  private readonly converse: BedrockConverse;

  constructor(
    readonly name: string,
    region: string,
    private readonly model: string,
    private readonly timeoutMs = 20_000,
    converse?: BedrockConverse,
  ) {
    if (converse) this.converse = converse;
    else {
      const client = new BedrockRuntimeClient({ region, maxAttempts: 2 });
      this.converse = (input, signal) => client.send(new ConverseCommand(input), { abortSignal: signal });
    }
  }

  async complete(system: string, messages: ChatMessage[]): Promise<ProviderReply> {
    let out: ConverseCommandOutput;
    try {
      out = await this.converse(
        { modelId: this.model, system: [{ text: system }], messages: messages.map((m) => ({ role: m.role, content: [{ text: m.content }] })), inferenceConfig: { maxTokens: 1024 } },
        AbortSignal.timeout(this.timeoutMs),
      );
    } catch (e) {
      const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new ProviderError('timeout', `${this.name}: timed out`);
      if (err?.$metadata?.httpStatusCode) throw new ProviderError('http_error', `${this.name}: ${err.name ?? 'error'} (HTTP ${err.$metadata.httpStatusCode})`);
      throw new ProviderError('unavailable', `${this.name}: ${err?.name ?? 'unreachable'}`);
    }
    const text = (out.output?.message?.content ?? []).map((c) => ('text' in c && typeof c.text === 'string' ? c.text : '')).join('');
    if (!text) throw new ProviderError('malformed', `${this.name}: no text content in the response`);
    return { text, model: this.model, inputTokens: Number(out.usage?.inputTokens ?? 0), outputTokens: Number(out.usage?.outputTokens ?? 0) };
  }
}

export const SYSTEM_PROMPT =
  'You are the Vertex assistant for strata and facilities staff. Answer briefly. If you are not sure, say so. You cannot change data; you may only suggest next steps.';

const serviceRequestArgs = z.object({ propertyId: z.string().uuid(), locationId: z.string().uuid().optional(), assetId: z.string().uuid().optional(), title: z.string().min(1).max(200), description: z.string().max(4000).optional(), category: z.string().min(1).max(50).optional() });

@Injectable()
export class AiGateway {
  private readonly log = new Logger('AiGateway');
  /** Ordered provider chain (built from config; tests may replace it). */
  providers: LlmProvider[];

  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly workOrders: WorkOrdersService,
  ) {
    this.providers = [];
    if (config.ANTHROPIC_API_KEY) this.providers.push(new MessagesApiProvider('anthropic', config.AI_PROVIDER_URL, config.AI_MODEL_MAIN, config.ANTHROPIC_API_KEY, config.AI_TIMEOUT_MS));
    if (config.AI_BEDROCK_MODEL) this.providers.push(new BedrockProvider('bedrock', config.AI_BEDROCK_REGION, config.AI_BEDROCK_MODEL, config.AI_TIMEOUT_MS));
    if (config.GROQ_API_KEY) this.providers.push(new ChatCompletionsProvider('groq', config.GROQ_API_URL, config.AI_GROQ_MODEL, config.GROQ_API_KEY, config.AI_TIMEOUT_MS));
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
        const month = new Date().toISOString().slice(0, 7) + '-01';
        const costMicroUsd = reply.inputTokens * 3 + reply.outputTokens * 15;
        await sql`
          INSERT INTO ai.usage (tenant_id, month, input_tokens, output_tokens, cost_micro_usd)
          VALUES (${tenantId}::uuid, ${month}::date, ${reply.inputTokens}, ${reply.outputTokens}, ${costMicroUsd})
          ON CONFLICT (tenant_id, month) DO UPDATE SET
            input_tokens = ai.usage.input_tokens + EXCLUDED.input_tokens,
            output_tokens = ai.usage.output_tokens + EXCLUDED.output_tokens,
            cost_micro_usd = ai.usage.cost_micro_usd + EXCLUDED.cost_micro_usd
        `.execute(this.tx);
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

  /** Executes an RBAC- and product-checked read tool over the tenant's data and logs it to ai.tool_calls (VX-066). */
  async runReadTool(conversationId: string, tool: 'strata_scheme_summary' | 'fm_work_order_summary', args: Record<string, unknown> = {}) {
    await this.conversation(conversationId);
    const p = this.me();
    const tenantId = this.tenantTx.currentTenantId();
    const started = Date.now();
    const msgId = randomUUID();
    await this.tx.insertInto('ai.messages').values({ id: msgId, tenant_id: tenantId, conversation_id: conversationId, role: 'tool', content: `tool:${tool}` }).execute();

    let status: 'ok' | 'forbidden' | 'error' = 'ok';
    let summary: Record<string, unknown> = {};

    if (tool === 'strata_scheme_summary') {
      if (!(p.products ?? []).includes('strata') || !can(p, 'strata.scheme.read').allowed) {
        status = 'forbidden';
        summary = { error: 'Missing strata license or strata.scheme.read permission' };
      } else {
        // Only the schemes the caller can read (VX-007 scope predicates; AIT-03): the tool sees what the user sees.
        const schemeScope = scopeOf(p, 'strata.scheme.read');
        const schemes = await this.tx
          .selectFrom('strata.schemes as s')
          .select(['s.id', 's.name', 's.registration_no'])
          .where('s.deleted_at', 'is', null)
          .where((eb) => scopeWhere(eb, schemeScope, { scheme: 's.id' }))
          .execute();
        summary = {
          schemeCount: schemes.length,
          schemes: schemes.slice(0, 10).map((s) => ({ id: s.id, name: s.name, registrationNo: s.registration_no })),
        };
        // Arrears figures only for callers who manage arrears, and only on the lots in their arrears scope.
        if (can(p, 'strata.arrears.manage').allowed) {
          const arrearsScope = scopeOf(p, 'strata.arrears.manage');
          const arrears = await this.tx
            .selectFrom('strata.arrears_cases as a')
            .innerJoin('strata.lots as l', 'l.id', 'a.lot_id')
            .select(['a.id', 'a.balance_cents'])
            .where('a.status', 'in', ['open', 'referred'])
            .where((eb) => scopeWhere(eb, arrearsScope, { scheme: 'l.scheme_id', lot: 'l.id' }))
            .execute();
          summary.openArrearsCount = arrears.length;
          summary.openArrearsCents = arrears.reduce((sum, a) => sum + Number(a.balance_cents), 0);
        }
      }
    } else if (tool === 'fm_work_order_summary') {
      if (!(p.products ?? []).includes('fm') || !can(p, 'fm.workorder.read').allowed) {
        status = 'forbidden';
        summary = { error: 'Missing fm license or fm.workorder.read permission' };
      } else {
        // The same reach as GET /fm/work-orders (property/region/client scope, or a technician's own jobs).
        const wos = await this.workOrders.listQuery('fm.workorder.read').execute();
        summary = {
          total: wos.length,
          open: wos.filter((w) => !['completed', 'verified', 'closed', 'cancelled'].includes(w.status)).length,
          atRisk: wos.filter((w) => w.sla_state === 'at_risk').length,
          breached: wos.filter((w) => w.sla_state === 'breached').length,
        };
      }
    }

    const durationMs = Date.now() - started;
    await this.tx.insertInto('ai.tool_calls').values({ id: randomUUID(), tenant_id: tenantId, message_id: msgId, tool, args: JSON.stringify(args), result_summary: JSON.stringify(summary), status, duration_ms: durationMs }).execute();
    if (status === 'forbidden') throw Errors.forbidden(String(summary.error));
    return { tool, status, durationMs, summary };
  }

  /** Creates an action proposal requiring explicit human confirmation (ADR-011). */
  async proposeAction(conversationId: string, action: 'create_task' | 'create_service_request', args: Record<string, unknown>) {
    await this.conversation(conversationId);
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await this.tx
      .insertInto('ai.action_proposals')
      .values({ id, tenant_id: this.tenantTx.currentTenantId(), conversation_id: conversationId, user_id: this.me().actorId, action, args: JSON.stringify(args), status: 'proposed', expires_at: expiresAt })
      .execute();
    await this.changes.record(this.tx, { action: 'ai.proposal.create', entityType: 'ai_action_proposal', entityId: id, after: { action, args } }, { type: 'ai.proposal.created', subject: { type: 'ai_action_proposal', id }, data: { action } });
    return { id, conversationId, action, args, status: 'proposed', expiresAt: expiresAt.toISOString() };
  }

  async listProposals() {
    const rows = await this.tx.selectFrom('ai.action_proposals').selectAll().where('user_id', '=', this.me().actorId).orderBy('expires_at', 'desc').execute();
    return { items: rows.map((r) => ({ id: r.id, conversationId: r.conversation_id, action: r.action, args: r.args, status: r.status, expiresAt: r.expires_at, result: r.result ?? null })) };
  }

  async confirmProposal(id: string) {
    const p = this.me();
    const prop = await this.tx.selectFrom('ai.action_proposals').selectAll().where('id', '=', id).where('user_id', '=', p.actorId).executeTakeFirst();
    if (!prop) throw Errors.notFound('Proposal not found');
    if (prop.status !== 'proposed') throw new AppError(409, 'INVALID_STATE', { detail: `proposal is ${prop.status}` });
    if (new Date(prop.expires_at) < new Date()) {
      await this.tx.updateTable('ai.action_proposals').set({ status: 'expired' }).where('id', '=', id).execute();
      throw new AppError(409, 'INVALID_STATE', { detail: 'proposal expired' });
    }

    const args = (prop.args ?? {}) as Record<string, unknown>;
    let result: Record<string, unknown> = {};
    if (prop.action === 'create_task') {
      // Tasks are assigned to the confirming user, so any write-capable task.manage holder may create one.
      if (!can(p, 'task.manage', undefined, true).allowed) throw Errors.forbidden('Missing task.manage permission');
      const taskId = randomUUID();
      await this.tx.insertInto('platform.tasks').values({ id: taskId, tenant_id: this.tenantTx.currentTenantId(), title: String(args.title ?? 'AI Follow-up Task'), assignee_user_id: p.actorId, status: 'open' }).execute();
      result = { taskId };
    } else if (prop.action === 'create_service_request') {
      // The same path as staff requests (number, placement checks, property reach for fm.request.create), and only in a
      // tenant that licenses FM (/ai is not under /fm, so the product guard does not apply here).
      if (!(p.products ?? []).includes('fm')) throw Errors.productNotLicensed('fm');
      const parsed = serviceRequestArgs.safeParse(args);
      if (!parsed.success) throw Errors.validation(parsed.error.issues.map((i) => ({ path: `/args/${i.path.join('/')}`, code: 'INVALID', message: i.message })));
      const a = parsed.data;
      const created = await this.workOrders.createRequest({ propertyId: a.propertyId, locationId: a.locationId, assetId: a.assetId, category: a.category ?? 'general', description: [a.title, a.description].filter(Boolean).join('\n\n'), source: 'staff' });
      result = { serviceRequestId: created.request.id, number: created.request.number };
    }

    await this.tx.updateTable('ai.action_proposals').set({ status: 'executed', result: JSON.stringify(result) }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'ai.proposal.confirm', entityType: 'ai_action_proposal', entityId: id, after: { status: 'executed', result } }, { type: 'ai.proposal.executed', subject: { type: 'ai_action_proposal', id }, data: { action: prop.action, result } });
    return { id, status: 'executed', result };
  }

  async discardProposal(id: string) {
    const prop = await this.tx.selectFrom('ai.action_proposals').selectAll().where('id', '=', id).where('user_id', '=', this.me().actorId).executeTakeFirst();
    if (!prop) throw Errors.notFound('Proposal not found');
    if (prop.status !== 'proposed') throw new AppError(409, 'INVALID_STATE', { detail: `proposal is ${prop.status}` });
    await this.tx.updateTable('ai.action_proposals').set({ status: 'discarded' }).where('id', '=', id).execute();
    return { id, status: 'discarded' };
  }

  async usageSummary() {
    const rows = await this.tx.selectFrom('ai.usage').selectAll().orderBy('month', 'desc').limit(12).execute();
    return {
      items: rows.map((r) => ({
        month: r.month instanceof Date ? r.month.toISOString().slice(0, 10) : String(r.month),
        inputTokens: Number(r.input_tokens),
        outputTokens: Number(r.output_tokens),
        costMicroUsd: Number(r.cost_micro_usd),
      })),
    };
  }
}
