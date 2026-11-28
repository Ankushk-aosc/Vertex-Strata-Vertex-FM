/**
 * Assistant API (VX-066 part; API_CATALOG "AI"): POST /ai/conversations, GET /ai/conversations/{id},
 * POST /ai/conversations/{id}/messages. JSON replies for the POC; the SSE stream (OPENAPI) is not built yet.
 * A conversation belongs to the user who started it (others get 404).
 */
import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../auth/rbac/rbac';
import { TenantTransaction } from '../core/database';
import { ZodPipe } from '../core/validation';
import { FmModule } from '../fm/fm.module';
import { AiGateway } from './ai.gateway';

const createSchema = z.object({ product: z.enum(['strata', 'fm']).optional(), context: z.record(z.unknown()).optional() }).strict();
const messageSchema = z.object({ content: z.string().trim().min(1).max(4000) }).strict();
const toolSchema = z.object({ tool: z.enum(['strata_scheme_summary', 'fm_work_order_summary']), args: z.record(z.unknown()).optional() }).strict();
const proposalSchema = z.object({ action: z.enum(['create_task', 'create_service_request']), args: z.record(z.unknown()) }).strict();

@Controller('ai')
export class AiController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ai: AiGateway,
  ) {}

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
  async send(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(messageSchema)) body: z.infer<typeof messageSchema>) {
    // The user turn is committed separately so it survives a provider failure.
    try {
      return await this.tenantTx.run(() => this.ai.send(id, body.content));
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
  confirm(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.ai.confirmProposal(id));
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

@Module({ imports: [FmModule], controllers: [AiController], providers: [AiGateway], exports: [AiGateway] })
export class AiModule {}
