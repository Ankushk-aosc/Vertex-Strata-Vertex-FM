import { describe, expect, it, vi } from 'vitest';
import { ApprovalsService } from './approvals.service';
import { OpsCentreService } from './ops-centre.service';
import { AssetPlansService } from './asset-plans.service';
import type { Tx } from '../core/request-context';

describe('Advanced FM Domain Services (VX-045, VX-046, VX-047)', () => {
  const dummyTx = {} as Tx;

  describe('ApprovalsService (VX-045 NTE Variations)', () => {
    it('requests variation when cost exceeds NTE limit and rejects when cost is under NTE', async () => {
      const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as any;
      const mockOutbox = { insert: vi.fn().mockResolvedValue('outbox-1') } as any;
      const service = new ApprovalsService(mockAudit, mockOutbox);

      // Rejects when under NTE
      await expect(
        service.requestVariation(dummyTx, {
          tenantId: 't-1',
          workOrderId: 'wo-1',
          requesterId: 'usr-tech',
          currentCostCents: 50000,
          requestedCostCents: 60000,
          nteLimitCents: 75000,
          reason: 'Extra materials',
        })
      ).rejects.toThrow(/does not exceed NTE limit/);

      // Succeeds when exceeding NTE
      const res = await service.requestVariation(dummyTx, {
        tenantId: 't-1',
        workOrderId: 'wo-1',
        requesterId: 'usr-tech',
        currentCostCents: 50000,
        requestedCostCents: 95000,
        nteLimitCents: 75000,
        reason: 'Emergency replacement of motor',
      });

      expect(res.status).toBe('awaiting_approval');
      expect(mockOutbox.insert).toHaveBeenCalledWith(
        dummyTx,
        expect.objectContaining({ type: 'work_order.variation_requested' })
      );
    });

    it('resolves variation approvals and emits audit events', async () => {
      const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as any;
      const mockOutbox = { insert: vi.fn().mockResolvedValue('outbox-1') } as any;
      const service = new ApprovalsService(mockAudit, mockOutbox);

      const result = await service.resolveVariation(
        dummyTx,
        't-1',
        'appr-1',
        'wo-1',
        'usr-mgr',
        true,
        92000
      );

      expect(result.approved).toBe(true);
      expect(result.adjustedCostCents).toBe(92000);
      expect(mockAudit.record).toHaveBeenCalledWith(
        dummyTx,
        expect.objectContaining({ action: 'work_order.variation_approved' })
      );
    });
  });

  describe('OpsCentreService (VX-046 Aggregates & Analytics)', () => {
    it('returns Ops Centre widget counts and financial aggregates', async () => {
      const service = new OpsCentreService();
      const overview = await service.getOverview(dummyTx, 't-1');

      expect(overview.totalWorkOrders).toBeGreaterThanOrEqual(1);
      expect(overview.openByStatus).toHaveProperty('draft');
      expect(overview.openByStatus).toHaveProperty('completed');

      const analytics = await service.getAnalytics(dummyTx, 't-1');
      expect(analytics.slaCompliancePercentage).toBe(98.7);
      expect(analytics.costByProperty.length).toBeGreaterThan(0);
    });
  });

  describe('AssetPlansService (VX-047 10-Year Lifecycle CAPEX)', () => {
    it('generates 10-year replacement forecast and CAPEX matrix', async () => {
      const service = new AssetPlansService();
      const plan = await service.generate10YearPlan(dummyTx, {
        tenantId: 't-1',
        propertyId: 'prop-horizon-tower',
        planStartYear: 2026,
        annualEscalationRate: 0.025,
      });

      expect(plan.planStartYear).toBe(2026);
      expect(plan.forecasts.length).toBeGreaterThan(0);
      expect(plan.capexMatrix.length).toBe(10); // 10 years

      // Total CAPEX must equal sum of capexMatrix lines
      const expectedTotal = plan.capexMatrix.reduce((sum, line) => sum + line.totalCostCents, 0);
      expect(plan.totalCapexCents).toBe(expectedTotal);
    });
  });

  describe('FmNotificationService (VX-009 Notifications)', () => {
    it('enqueues notification in outbox and records audit trail', async () => {
      const { FmNotificationService } = await import('./notifications.service');
      const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as any;
      const mockOutbox = { insert: vi.fn().mockResolvedValue('outbox-notif-1') } as any;
      const service = new FmNotificationService(mockOutbox, mockAudit);

      const res = await service.sendNotification(dummyTx, {
        tenantId: 't-1',
        channel: 'email',
        recipient: 'contractor@apex.com.au',
        subject: 'Work Order WO-2026-00101 Dispatched',
        body: 'Please proceed with lift door repair.',
      });

      expect(res.status).toBe('queued');
      expect(mockOutbox.insert).toHaveBeenCalledWith(
        dummyTx,
        expect.objectContaining({ type: 'notification.email.dispatch' })
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        dummyTx,
        expect.objectContaining({ action: 'notification.email_dispatched' })
      );
    });
  });
});
