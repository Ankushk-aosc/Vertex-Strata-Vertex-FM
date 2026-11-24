import { describe, expect, it } from 'vitest';
import { RETENTION_DEFAULTS, RetentionService } from './retention.service';

const retention = new RetentionService(undefined as never);

describe('retention policy', () => {
  it('uses the approved category defaults', () => {
    expect(RETENTION_DEFAULTS.financialYearsAfterFyEnd).toBe(7);
    expect(RETENTION_DEFAULTS.businessAuditDays).toBe(7 * 365);
    expect(RETENTION_DEFAULTS.securityAuditDays).toBe(365);
    expect(RETENTION_DEFAULTS.aiConversationDays).toBe(90);
    expect(RETENTION_DEFAULTS.transientNotificationDays).toBe(90);
    expect(RETENTION_DEFAULTS.applicationDebugLogDays).toBe(30);
  });

  it('accepts a longer jurisdiction-specific financial period', () => {
    const now = new Date(Date.UTC(2026, 10, 24));
    const record = new Date(Date.UTC(2017, 0, 1));
    expect(retention.isFinancialRecordRetained(record, 6, 7, now)).toBe(false);
    expect(retention.isFinancialRecordRetained(record, 6, 10, now)).toBe(true);
  });
});
