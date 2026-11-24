import { Injectable } from '@nestjs/common';
import { TenantTransaction } from './database';

export interface PurgeResult {
  purgedAiConversations: number;
  purgedAiMessages: number;
  purgedAiToolCalls: number;
  purgedNotifications: number;
  purgedTenantsCount: number;
}

export const RETENTION_DEFAULTS = {
  financialYearsAfterFyEnd: 7,
  businessAuditDays: 7 * 365,
  securityAuditDays: 365,
  aiConversationDays: 90,
  transientNotificationDays: 90,
  businessNotificationDays: 2 * 365,
  ordinaryWorkOrderDaysAfterClosure: 7 * 365,
  buildingWorkOrderDaysAfterClosure: 7 * 365,
  safetyWorkOrderDaysAfterClosure: 7 * 365,
  applicationDebugLogDays: 30,
} as const;

@Injectable()
export class RetentionService {
  constructor(private readonly transactions: TenantTransaction) {}

  /**
   * Purges AI conversations, messages and tool calls older than retentionDays (default 90 days).
   * As specified in DATA_GOVERNANCE.md: AI conversations/messages 90 days.
   */
  async purgeExpiredAiData(retentionDays = RETENTION_DEFAULTS.aiConversationDays, tenantId?: string): Promise<{
    conversations: number;
    messages: number;
    toolCalls: number;
  }> {
    return this.transactions.run(async (tx) => {
      const cutoffDate = new Date(Date.now() - retentionDays * 86400000).toISOString();

      // Find conversations to purge
      let query = tx
        .selectFrom('ai.conversations')
        .select('id')
        .where('created_at', '<', cutoffDate as unknown as Date);

      if (tenantId) query = query.where('tenant_id', '=', tenantId);
      const expiredConvs = await query.execute();
      const convIds = expiredConvs.map((c) => c.id);

      if (convIds.length === 0) {
        return { conversations: 0, messages: 0, toolCalls: 0 };
      }

      // Tool-call audit has a seven-year proposed retention. Never silently
      // remove it as part of the shorter conversation cleanup.
      const expiredMessages = await tx
        .selectFrom('ai.messages')
        .select('id')
        .where('conversation_id', 'in', convIds)
        .execute();
      const messageIds = expiredMessages.map((m) => m.id);

      if (messageIds.length > 0) {
        const audit = await tx.selectFrom('ai.tool_calls').select('id').where('message_id', 'in', messageIds).executeTakeFirst();
        if (audit) throw new Error('Retention blocked: tool-call audit requires a separate approved archive policy');
        await tx.deleteFrom('ai.messages').where('id', 'in', messageIds).execute();
      }

      const deletedConvs = await tx.deleteFrom('ai.conversations').where('id', 'in', convIds).executeTakeFirst();

      return {
        conversations: Number(deletedConvs.numDeletedRows),
        messages: messageIds.length,
        toolCalls: 0,
      };
    });
  }

  /**
   * Purges only notifications explicitly classified as transient. Business and
   * statutory notices follow separate archive-aware retention rules.
   */
  async purgeExpiredNotifications(
    retentionDays = RETENTION_DEFAULTS.transientNotificationDays,
    tenantId?: string,
  ): Promise<{ notifications: number }> {
    return this.transactions.run(async (tx) => {
      const cutoffDate = new Date(Date.now() - retentionDays * 86400000).toISOString();

      let query = tx.deleteFrom('platform.notifications')
        .where('retention_class', '=', 'transient')
        .where('created_at', '<', cutoffDate as unknown as Date);
      if (tenantId) query = query.where('tenant_id', '=', tenantId);

      const result = await query.executeTakeFirst();
      return { notifications: Number(result.numDeletedRows) };
    });
  }

  /**
   * Evaluates financial retention status (7 years after FY end).
   * Records within 7 years of FY end cannot be purged.
   */
  isFinancialRecordRetained(
    recordDate: Date | string,
    fyEndMonth = 6,
    retentionYears: number = RETENTION_DEFAULTS.financialYearsAfterFyEnd,
    now = new Date(),
  ): boolean {
    const date = new Date(recordDate);
    const recordYear = date.getUTCFullYear();
    const recordMonth = date.getUTCMonth() + 1;

    // Determine FY end year for this record
    const fyEndYear = recordMonth <= fyEndMonth ? recordYear : recordYear + 1;
    const currentYear = now.getUTCFullYear();

    // Must be retained for 7 full years after the end of the financial year
    return currentYear - fyEndYear < retentionYears;
  }

  /**
   * Runs all automated lifecycle retention and cleanup tasks.
   */
  async runLifecyclePurge(tenantId?: string): Promise<PurgeResult> {
    const aiResult = await this.purgeExpiredAiData(RETENTION_DEFAULTS.aiConversationDays, tenantId);
    const notifResult = await this.purgeExpiredNotifications(RETENTION_DEFAULTS.transientNotificationDays, tenantId);

    return {
      purgedAiConversations: aiResult.conversations,
      purgedAiMessages: aiResult.messages,
      purgedAiToolCalls: aiResult.toolCalls,
      purgedNotifications: notifResult.notifications,
      purgedTenantsCount: 0,
    };
  }
}
