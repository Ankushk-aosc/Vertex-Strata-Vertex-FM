import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { RETENTION_DEFAULTS, RetentionService } from '../../src/core/retention.service';
import { APP_DATABASE_URL } from './helpers';

const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
const retention = new RetentionService(transactions);

afterAll(() => db.destroy());

describe('Data Retention & Purging (DATA_GOVERNANCE.md)', () => {
  it('purges AI conversations and messages older than 90 days while preserving recent ones', async () => {
    const tenantId = randomUUID();
    const userId = randomUUID();

    await requestContext.run({ principal: { tenantId, actorId: userId, actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: 'AI Retention Test', slug: tenantId, products: ['strata'], currency: 'AUD',
        }).execute();

        await tx.insertInto('platform.users').values({
          id: userId, name: 'AI User', status: 'active',
        }).execute();

        const oldConvId = randomUUID();
        const recentConvId = randomUUID();

        // 100 days ago (expired)
        const oldDate = new Date(Date.now() - 100 * 86400000);
        // 10 days ago (active)
        const recentDate = new Date(Date.now() - 10 * 86400000);

        await tx.insertInto('ai.conversations').values([
          { id: oldConvId, tenant_id: tenantId, user_id: userId, created_at: oldDate },
          { id: recentConvId, tenant_id: tenantId, user_id: userId, created_at: recentDate },
        ]).execute();

        const oldMsgId = randomUUID();
        const recentMsgId = randomUUID();

        await tx.insertInto('ai.messages').values([
          { id: oldMsgId, tenant_id: tenantId, conversation_id: oldConvId, role: 'user', content: 'Old question', created_at: oldDate },
          { id: recentMsgId, tenant_id: tenantId, conversation_id: recentConvId, role: 'user', content: 'Recent question', created_at: recentDate },
        ]).execute();

        const toolId = randomUUID();
        await tx.insertInto('ai.tool_calls').values({
          id: toolId, tenant_id: tenantId, message_id: oldMsgId, tool: 'search', args: {}, status: 'ok',
        }).execute();

        await expect(retention.purgeExpiredAiData(90, tenantId)).rejects.toThrow('separate approved archive policy');
        expect(await tx.selectFrom('ai.conversations').select('id').where('id', '=', oldConvId).executeTakeFirst()).toBeDefined();
        await tx.deleteFrom('ai.tool_calls').where('id', '=', toolId).execute();

        const result = await retention.purgeExpiredAiData(90, tenantId);
        expect(result.conversations).toBe(1);
        expect(result.messages).toBe(1);
        expect(result.toolCalls).toBe(0);

        // Verify old conversation is deleted and recent conversation is preserved
        const remainingConvs = await tx.selectFrom('ai.conversations').selectAll().where('tenant_id', '=', tenantId).execute();
        expect(remainingConvs).toHaveLength(1);
        expect(remainingConvs[0]?.id).toBe(recentConvId);
      }),
    );
  });

  it('correctly calculates 7-year statutory financial retention window', () => {
    const currentYear = new Date().getUTCFullYear();
    
    // A financial record from 2 years ago must be retained
    const twoYearsAgo = new Date(Date.UTC(currentYear - 2, 0, 1));
    expect(retention.isFinancialRecordRetained(twoYearsAgo)).toBe(true);

    // A financial record from 10 years ago can be archived / purged
    const tenYearsAgo = new Date(Date.UTC(currentYear - 10, 0, 1));
    expect(retention.isFinancialRecordRetained(tenYearsAgo)).toBe(false);
  });

  it('supports jurisdiction-specific financial retention periods', () => {
    const now = new Date(Date.UTC(2026, 10, 24));
    const record = new Date(Date.UTC(2017, 0, 1));
    expect(retention.isFinancialRecordRetained(record, 6, 7, now)).toBe(false);
    expect(retention.isFinancialRecordRetained(record, 6, 10, now)).toBe(true);
  });

  it('defines category-specific defaults', () => {
    expect(RETENTION_DEFAULTS.aiConversationDays).toBe(90);
    expect(RETENTION_DEFAULTS.transientNotificationDays).toBe(90);
    expect(RETENTION_DEFAULTS.securityAuditDays).toBe(365);
    expect(RETENTION_DEFAULTS.applicationDebugLogDays).toBe(30);
  });

  it('purges only expired transient notifications', async () => {
    const tenantId = randomUUID();
    const oldDate = new Date(Date.now() - 100 * 86400000);
    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: 'Notification Retention Test', slug: tenantId, products: ['strata'], currency: 'AUD',
        }).execute();
        await tx.insertInto('platform.notifications').values([
          { id: randomUUID(), tenant_id: tenantId, channel: 'in_app', template_key: 'status', payload: {}, created_at: oldDate, retention_class: 'transient' },
          { id: randomUUID(), tenant_id: tenantId, channel: 'email', template_key: 'invoice', payload: {}, created_at: oldDate, retention_class: 'business' },
          { id: randomUUID(), tenant_id: tenantId, channel: 'post', template_key: 'statutory-notice', payload: {}, created_at: oldDate, retention_class: 'statutory' },
        ]).execute();

        expect(await retention.purgeExpiredNotifications(90, tenantId)).toEqual({ notifications: 1 });
        const remaining = await tx.selectFrom('platform.notifications').select('retention_class as retentionClass')
          .orderBy('retention_class').execute();
        expect(remaining.map((row) => row.retentionClass)).toEqual(['business', 'statutory']);
      }),
    );
  });
});

