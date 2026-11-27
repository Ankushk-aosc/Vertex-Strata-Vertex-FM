/**
 * Assistant API (VX-066 part; API_CATALOG "AI"): POST /ai/conversations, GET /ai/conversations/{id},
 * POST /ai/conversations/{id}/messages. JSON replies for the POC; the SSE stream (OPENAPI) is not built yet.
 * A conversation belongs to the user who started it (others get 404).
 */
import { Readable } from 'node:stream';
import { Body, Controller, Get, Headers, Module, Param, ParseUUIDPipe, Patch, Post, Res, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { can } from '../auth/rbac/rbac';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission } from '../auth/rbac/rbac';
import { AuthModule } from '../auth/auth.module';
import { TenantTransaction } from '../core/database';
import { ZodPipe } from '../core/validation';
import { AppError, Errors } from '../core/errors';
import { currentContext } from '../core/request-context';
import { AiGateway } from './ai.gateway';
import { AiRateLimit } from './ai-rate-limit';
import { DocumentsModule } from '../platform/documents/documents.controller';
import { NotificationsModule } from '../platform/notifications/notifications.controller';
import { StrataModule } from '../strata/strata.module';
import { FmModule } from '../fm/fm.module';
import { DocumentIndexer, DocumentRag } from './document-rag';
import { ProviderSettingsModule } from './provider-settings.controller';
import { InvoiceExtractionController } from './extraction/invoice-extraction.controller';
import { InvoiceExtractionService } from './extraction/invoice-extraction.service';
import { LocalOcrEngine, OcrService } from './extraction/ocr.service';
import { PdfTextExtractorService } from './extraction/pdf-text-extractor.service';
import { EvalController } from './evaluation/eval.controller';
import { EvalRunnerService } from './evaluation/eval-runner.service';
import { BylawController } from './bylaws/bylaw.controller';
import { BylawExtractorService } from './bylaws/bylaw-extractor.service';
import { BylawChunkerService } from './bylaws/bylaw-chunker.service';
import { BylawKnowledgeBaseService } from './bylaws/bylaw-knowledge-base.service';

const createSchema = z.object({ product: z.enum(['strata', 'fm']).optional(), context: z.record(z.unknown()).optional() }).strict();
const messageSchema = z.object({ content: z.string().trim().min(1).max(4000) }).strict();
const ownerQuestionSchema = z.object({ question: z.string().trim().min(1).max(400), schemeId: z.string().uuid().optional() }).strict();
const toolSchema = z.object({ tool: z.enum(['strata_scheme_summary', 'fm_work_order_summary', 'search_documents']), args: z.record(z.unknown()).optional() }).strict();
const proposalSchema = z.object({ action: z.enum(['create_task', 'create_service_request']), args: z.record(z.unknown()) }).strict();
const sourceEmailSchema = z.object({
  from: z.string().email().max(254),
  subject: z.string().trim().max(998).optional(),
  body: z.string().max(20_000),
}).strict();
const draftSchema = z.object({ sourceEmail: sourceEmailSchema }).strict();
const editDraftSchema = z.object({ draft: z.string().trim().min(1).max(20_000) }).strict();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DraftRow = Record<string, any>;
const draftDto = (row: DraftRow) => {
  const source = row.source_message as { email: unknown; senderMatched: boolean; warning: string | null; reviewedAt?: string | null };
  return {
    id: row.id,
    status: row.status,
    sourceEmail: source.email,
    senderMatched: source.senderMatched,
    warning: source.warning,
    reviewedAt: source.reviewedAt ?? null,
    draft: row.status === 'edited' ? row.final_text : row.draft,
    contactId: row.contact_id,
    createdAt: row.created_at,
  };
};

async function ownerEmailFacts(tx: import('../core/request-context').Tx, contactId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = await tx.selectFrom('strata.ownerships as o')
    .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
    .innerJoin('strata.schemes as s', 's.id', 'l.scheme_id')
    .select(['l.id as lotId', 'l.lot_number as lotNumber', 'l.unit_label as unitLabel', 's.name as schemeName'])
    .where('o.contact_id', '=', contactId).where('o.valid_from', '<=', today)
    .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', today)]))
    .where('l.deleted_at', 'is', null).where('s.deleted_at', 'is', null).limit(20).execute();
  const output = [];
  for (const lot of rows) {
    const charges = await tx.selectFrom('strata.charges').select(['outstanding_cents', 'due_date'])
      .where('lot_id', '=', lot.lotId).where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['void', 'written_off']).orderBy('due_date').execute();
    output.push({
      lot: lot.lotNumber, unitLabel: lot.unitLabel, scheme: lot.schemeName,
      balanceCents: charges.reduce((sum, charge) => sum + Number(charge.outstanding_cents), 0),
      oldestOutstandingDueDate: charges.length ? String(charges[0]!.due_date).slice(0, 10) : null,
    });
  }
  return output;
}

@Controller('ai')
export class AiController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ai: AiGateway,
    private readonly rag: DocumentRag,
    private readonly rateLimit: AiRateLimit,
  ) {}

  @Post('drafts')
  @Permission('ai.draft.create')
  createDraft(@Body(new ZodPipe(draftSchema)) body: z.infer<typeof draftSchema>) {
    return this.tenantTx.run(async (tx) => {
      const principal = currentContext()?.principal;
      if (!principal || principal.actorType !== 'user' || !(principal.products ?? []).includes('strata') ||
          !can(principal, 'strata.ledger.read').allowed || !can(principal, 'strata.scheme.read').allowed) throw Errors.forbidden();
      await this.ai.assertDraftEnabled();
      await this.rateLimit.take(principal.tenantId, principal.actorId);
      const matches = await tx.selectFrom('platform.contacts').select(['id', 'kind', 'first_name', 'last_name', 'company_name', 'email', 'roles'])
        .where('deleted_at', 'is', null).where(sql<string>`lower(email::text)`, '=', body.sourceEmail.from.trim().toLowerCase()).execute();
      const match = matches.length === 1 && matches[0]!.roles.includes('owner') ? matches[0]! : undefined;
      const facts = match ? await ownerEmailFacts(tx, match.id as string) : [];
      const verifiedFacts = facts.length ? { owner: match!.kind === 'company' ? match!.company_name : [match!.first_name, match!.last_name].filter(Boolean).join(' '), lots: facts } : {};
      const generated = await this.ai.draftOwnerReply(body.sourceEmail, verifiedFacts, Boolean(match && facts.length));
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      await tx.insertInto('ai.drafts').values({
        id, tenant_id: principal.tenantId, user_id: principal.actorId, source_message: JSON.stringify({
          email: body.sourceEmail, senderMatched: Boolean(match), contactId: match?.id ?? null,
          warning: match ? facts.length ? null : 'No current owner lot was found for this sender.' : 'Sender did not match a contact uniquely. Verify the sender before using personal account details.',
          reviewedAt: null,
          model: generated.model, inputTokens: generated.inputTokens, outputTokens: generated.outputTokens,
        }), contact_id: match ? String(match.id) : null, draft: generated.text, status: 'generated',
      }).execute();
      await this.ai.auditDraft(tx, id, principal.actorId, { contactMatched: Boolean(match), factCount: facts.length });
      return { id, status: 'generated', senderMatched: Boolean(match), warning: match ? facts.length ? undefined : 'No current owner lot was found for this sender.' : 'Sender did not match a contact uniquely. Verify the sender before using personal account details.', draft: generated.text, createdAt };
    });
  }

  @Get('drafts')
  @Permission('ai.draft.create')
  listDrafts() {
    return this.tenantTx.run(async (tx) => (await tx.selectFrom('ai.drafts').selectAll().where('user_id', '=', currentContext()!.principal!.actorId)
      .where('status', 'in', ['generated', 'edited']).orderBy('created_at', 'desc').limit(50).execute()).map(draftDto));
  }

  @Get('drafts/:id')
  @Permission('ai.draft.create')
  getDraft(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async (tx) => {
      const row = await tx.selectFrom('ai.drafts').selectAll().where('id', '=', id).where('user_id', '=', currentContext()!.principal!.actorId).executeTakeFirst();
      if (!row) throw Errors.notFound();
      return draftDto(row);
    });
  }

  @Patch('drafts/:id')
  @Permission('ai.draft.create')
  editDraft(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(editDraftSchema)) body: z.infer<typeof editDraftSchema>) {
    return this.tenantTx.run(async (tx) => {
      if (/[<>]|!\[|https?:\/\//i.test(body.draft)) throw Errors.validation([{ path: '/draft', code: 'INVALID', message: 'Draft must be plain text without links or markup' }]);
      const row = await tx.updateTable('ai.drafts').set({ final_text: body.draft, status: 'edited' })
        .where('id', '=', id).where('user_id', '=', currentContext()!.principal!.actorId).where('status', '=', 'generated')
        .returningAll().executeTakeFirst();
      if (!row) throw Errors.notFound();
      const message = row.source_message as Record<string, unknown>;
      const reviewedAt = new Date().toISOString();
      const updated = await tx.updateTable('ai.drafts').set({ source_message: JSON.stringify({ ...message, reviewedAt }) })
        .where('id', '=', id).where('user_id', '=', currentContext()!.principal!.actorId).returningAll().executeTakeFirstOrThrow();
      await this.ai.auditDraft(tx, id, currentContext()!.principal!.actorId, { status: 'edited' });
      return draftDto(updated);
    });
  }

  @Post('drafts/:id/discard')
  @Permission('ai.draft.create')
  discardDraft(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async (tx) => {
      const row = await tx.updateTable('ai.drafts').set({ status: 'discarded' })
        .where('id', '=', id).where('user_id', '=', currentContext()!.principal!.actorId)
        .where('status', 'in', ['generated', 'edited']).returning('id').executeTakeFirst();
      if (!row) throw Errors.notFound();
      await this.ai.auditDraft(tx, id, currentContext()!.principal!.actorId, { status: 'discarded' });
      return { id, status: 'discarded' };
    });
  }

  @Post('owner/by-laws')
  @Permission('document.read')
  async ownerByLaws(@Body(new ZodPipe(ownerQuestionSchema)) body: z.infer<typeof ownerQuestionSchema>) {
    const principal = currentContext()?.principal;
    const roles = principal?.roles?.filter(({ role }) => role === 'owner') ?? [];
    if (!principal || principal.actorType === 'service' || !principal.products?.includes('strata') || !roles.length) {
      throw Errors.forbidden();
    }
    await this.rateLimit.take(principal.tenantId, principal.actorId);
    return this.tenantTx.run(async (tx) => ({
      sources: await this.rag.ownerByLaws(tx, { ...principal, roles }, body.question, body.schemeId),
    }));
  }

  @Post('conversations')
  @Permission('ai.assistant.use')
  create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(() => this.ai.createConversation(body));
  }

  @Get('conversations/:id')
  @Permission('ai.assistant.use')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.ai.messages(id));
  }

  /** The user's message is saved even when every provider fails (503 AI_UNAVAILABLE), so a retry keeps the history. */
  @Post('conversations/:id/messages')
  @Permission('ai.assistant.use')
  async send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(messageSchema)) body: z.infer<typeof messageSchema>,
    @Headers('accept') accept: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    // The user turn is committed separately so it survives a provider failure.
    try {
      const result = await this.tenantTx.run(() => this.ai.send(id, body.content));
      if (!accept?.split(',').some((value) => value.split(';')[0]?.trim() === 'text/event-stream')) return result;
      const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      reply.code(200).header('cache-control', 'no-cache');
      return new StreamableFile(Readable.from([
        frame('tokens', { text: result.message.content }),
        ...(result.citations ?? []).map((citation) => frame('citation', citation)),
        frame('done', { messageId: result.message.id }),
      ]), { type: 'text/event-stream' });
    } catch (e) {
      const err = e as { code?: string; extensions?: { attempts?: unknown } };
      if (err.code === 'AI_UNAVAILABLE') await this.tenantTx.run(() => this.ai.saveUserTurn(id, body.content, err.extensions?.attempts));
      throw e;
    }
  }

  @Post('conversations/:id/tools')
  @Permission('ai.assistant.use')
  runTool(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(toolSchema)) body: z.infer<typeof toolSchema>) {
    return this.tenantTx.run(() => this.ai.runReadTool(id, body.tool, body.args ?? {}));
  }

  @Post('conversations/:id/proposals')
  @Permission('ai.assistant.use')
  propose(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(proposalSchema)) body: z.infer<typeof proposalSchema>) {
    return this.tenantTx.run(() => this.ai.proposeAction(id, body.action, body.args));
  }

  @Get('proposals')
  @Permission('ai.assistant.use')
  listProposals() {
    return this.tenantTx.run(() => this.ai.listProposals());
  }

  @Post('proposals/:id/confirm')
  @Permission('ai.assistant.use')
  async confirm(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.tenantTx.run(() => this.ai.confirmProposal(id));
    if (result.status === 'expired') throw new AppError(410, 'PROPOSAL_EXPIRED');
    return result;
  }

  @Post('proposals/:id/discard')
  @Permission('ai.assistant.use')
  discard(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.ai.discardProposal(id));
  }

  @Get('usage')
  @Permission('ai.settings.manage')
  usage() {
    return this.tenantTx.run(() => this.ai.usageSummary());
  }
}

@Module({
  imports: [AuthModule, DocumentsModule, NotificationsModule, ProviderSettingsModule, StrataModule, FmModule],
  controllers: [AiController, InvoiceExtractionController, EvalController, BylawController],
  providers: [
    AiGateway,
    AiRateLimit,
    DocumentRag,
    DocumentIndexer,
    InvoiceExtractionService,
    LocalOcrEngine,
    OcrService,
    PdfTextExtractorService,
    EvalRunnerService,
    BylawExtractorService,
    BylawChunkerService,
    BylawKnowledgeBaseService,
  ],
  exports: [
    AiGateway,
    DocumentIndexer,
    InvoiceExtractionService,
    LocalOcrEngine,
    OcrService,
    PdfTextExtractorService,
    EvalRunnerService,
    BylawExtractorService,
    BylawChunkerService,
    BylawKnowledgeBaseService,
  ],
})
export class AiModule {}
