import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { TenantTransaction } from './database';

export interface InvariantResult<T = unknown> {
  id: 'INV-01' | 'INV-02' | 'INV-03' | 'INV-04' | 'INV-05';
  name: string;
  passed: boolean;
  violationsCount: number;
  violations: T[];
}

export interface InvariantsSummary {
  timestamp: string;
  passed: boolean;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  results: Record<string, InvariantResult>;
}

@Injectable()
export class InvariantsService {
  constructor(private readonly transactions: TenantTransaction) {}

  /**
   * INV-01: Σ charges.outstanding per lot = receivable sub-ledger (1200/1210) balance for that lot − credits (2100)
   */
  async checkInv01Receivables(tenantId?: string): Promise<InvariantResult> {
    return this.transactions.run(async (tx) => {
      // 1. Get sum of outstanding charges per lot
      let chargesQuery = tx
        .selectFrom('strata.charges')
        .select([
          'tenant_id as tenantId',
          'scheme_id as schemeId',
          'lot_id as lotId',
          sql<string>`sum(outstanding_cents)::text`.as('chargesOutstandingCents'),
        ])
        .where('lot_id', 'is not', null)
        .groupBy(['tenant_id', 'scheme_id', 'lot_id']);

      if (tenantId) chargesQuery = chargesQuery.where('tenant_id', '=', tenantId);
      const chargeRows = await chargesQuery.execute();

      // 2. Get ledger subledger balance per lot: (1200 + 1210) - 2100
      let ledgerQuery = tx
        .selectFrom('strata.ledger_lines as l')
        .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
        .select([
          'l.tenant_id as tenantId',
          'l.scheme_id as schemeId',
          'l.lot_id as lotId',
          sql<string>`sum(CASE WHEN a.code IN ('1200','1210') THEN l.debit_cents - l.credit_cents ELSE 0 END)::text`.as('receivablesCents'),
          sql<string>`sum(CASE WHEN a.code = '2100' THEN l.credit_cents - l.debit_cents ELSE 0 END)::text`.as('creditsCents'),
        ])
        .where('l.lot_id', 'is not', null)
        .where('a.code', 'in', ['1200', '1210', '2100'])
        .groupBy(['l.tenant_id', 'l.scheme_id', 'l.lot_id']);

      if (tenantId) ledgerQuery = ledgerQuery.where('l.tenant_id', '=', tenantId);
      const ledgerRows = await ledgerQuery.execute();

      const ledgerMap = new Map<string, { receivables: bigint; credits: bigint }>();
      for (const row of ledgerRows) {
        ledgerMap.set(`${row.tenantId}:${row.lotId}`, {
          receivables: BigInt(row.receivablesCents),
          credits: BigInt(row.creditsCents),
        });
      }

      const violations: Array<{
        tenantId: string;
        schemeId: string;
        lotId: string;
        chargesOutstandingCents: string;
        expectedSubledgerCents: string;
        differenceCents: string;
      }> = [];

      for (const chg of chargeRows) {
        const key = `${chg.tenantId}:${chg.lotId}`;
        const ledg = ledgerMap.get(key) ?? { receivables: 0n, credits: 0n };
        const expectedSubledger = ledg.receivables - ledg.credits;
        const actualCharges = BigInt(chg.chargesOutstandingCents);

        if (expectedSubledger !== actualCharges) {
          violations.push({
            tenantId: chg.tenantId,
            schemeId: chg.schemeId,
            lotId: chg.lotId!,
            chargesOutstandingCents: actualCharges.toString(),
            expectedSubledgerCents: expectedSubledger.toString(),
            differenceCents: (actualCharges - expectedSubledger).toString(),
          });
        }
      }

      return {
        id: 'INV-01',
        name: 'Receivables Subledger Reconciliation',
        passed: violations.length === 0,
        violationsCount: violations.length,
        violations,
      };
    });
  }

  /**
   * INV-02: Trial balance per scheme sums to zero
   */
  async checkInv02TrialBalance(tenantId?: string): Promise<InvariantResult> {
    return this.transactions.run(async (tx) => {
      let query = tx
        .selectFrom('strata.ledger_lines')
        .select([
          'tenant_id as tenantId',
          'scheme_id as schemeId',
          sql<string>`sum(debit_cents)::text`.as('totalDebitCents'),
          sql<string>`sum(credit_cents)::text`.as('totalCreditCents'),
        ])
        .groupBy(['tenant_id', 'scheme_id']);

      if (tenantId) query = query.where('tenant_id', '=', tenantId);
      const rows = await query.execute();

      const violations: Array<{
        tenantId: string;
        schemeId: string;
        debitCents: string;
        creditCents: string;
        differenceCents: string;
      }> = [];

      for (const row of rows) {
        const debit = BigInt(row.totalDebitCents);
        const credit = BigInt(row.totalCreditCents);
        if (debit !== credit) {
          violations.push({
            tenantId: row.tenantId,
            schemeId: row.schemeId,
            debitCents: debit.toString(),
            creditCents: credit.toString(),
            differenceCents: (debit - credit).toString(),
          });
        }
      }

      return {
        id: 'INV-02',
        name: 'Zero-Sum Trial Balance Guard',
        passed: violations.length === 0,
        violationsCount: violations.length,
        violations,
      };
    });
  }

  /**
   * INV-03: Audit hash chain valid per tenant
   */
  async checkInv03AuditHashChain(tenantId?: string): Promise<InvariantResult> {
    return this.transactions.run(async (tx) => {
      let query = tx
        .selectFrom('platform.audit_events')
        .select(['id', 'tenant_id as tenantId', 'prev_hash as prevHash', 'hash', sql<string>`to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as('occurredAt'), 'actor_type as actorType', 'actor_id as actorId', 'action', 'entity_type as entityType', 'entity_id as entityId', 'trace_id as traceId'])
        .orderBy('occurred_at', 'asc')
        .orderBy('id', 'asc');

      if (tenantId) query = query.where('tenant_id', '=', tenantId);
      const events = await query.execute();

      const byTenant = new Map<string, typeof events>();
      for (const ev of events) {
        const tid = ev.tenantId ?? 'system';
        const list = byTenant.get(tid) ?? [];
        list.push(ev);
        byTenant.set(tid, list);
      }

      const violations: Array<{
        tenantId: string;
        eventId: string;
        reason: string;
        expectedHash?: string;
        actualHash?: string;
      }> = [];

      for (const [tid, tenantEvents] of byTenant.entries()) {
        let expectedPrevHash: string | null = null;
        for (const ev of tenantEvents) {
          if ((ev.prevHash?.trim() ?? null) !== expectedPrevHash) {
            violations.push({
              tenantId: tid,
              eventId: ev.id,
              reason: 'PREV_HASH_BROKEN',
              expectedHash: expectedPrevHash ?? undefined,
              actualHash: ev.prevHash ?? undefined,
            });
          }
          const event = {
            action: ev.action, actor_id: ev.actorId, actor_type: ev.actorType,
            entity_id: ev.entityId, entity_type: ev.entityType, id: ev.id,
            occurred_at: ev.occurredAt,
            tenant_id: ev.tenantId, trace_id: ev.traceId,
          };
          const expected = createHash('sha256').update(ev.prevHash ?? '').update(JSON.stringify(event, Object.keys(event).sort())).digest('hex');
          if (expected !== ev.hash.trim()) violations.push({ tenantId: tid, eventId: ev.id, reason: 'HASH_MISMATCH', expectedHash: expected, actualHash: ev.hash });
          expectedPrevHash = ev.hash.trim();
        }
      }

      return {
        id: 'INV-03',
        name: 'Audit Hash Chain Integrity',
        passed: violations.length === 0,
        violationsCount: violations.length,
        violations,
      };
    });
  }

  /**
   * INV-04: No WO closed/verified without completed_at
   */
  async checkInv04WorkOrderEvidence(tenantId?: string): Promise<InvariantResult> {
    return this.transactions.run(async (tx) => {
      let query = tx
        .selectFrom('fm.work_orders')
        .select(['id', 'tenant_id as tenantId', 'number', 'status', 'completed_at as completedAt'])
        .where('status', 'in', ['closed', 'verified'])
        .where('completed_at', 'is', null);

      if (tenantId) query = query.where('tenant_id', '=', tenantId);
      const invalidWorkOrders = await query.execute();

      return {
        id: 'INV-04',
        name: 'Work Order Completion Evidence Guard',
        passed: invalidWorkOrders.length === 0,
        violationsCount: invalidWorkOrders.length,
        violations: invalidWorkOrders,
      };
    });
  }

  /**
   * INV-05: Stored supplier compliance_status equals recomputation (BR-SUP-01)
   */
  async checkInv05SupplierCompliance(tenantId?: string): Promise<InvariantResult> {
    return this.transactions.run(async (tx) => {
      const today = new Date().toISOString().slice(0, 10);
      const warningWindowDays = 30;
      const warningDate = new Date(Date.now() + warningWindowDays * 86400000).toISOString().slice(0, 10);

      let supplierQuery = tx
        .selectFrom('common.suppliers')
        .select(['id', 'tenant_id as tenantId', 'name', 'compliance_status as storedStatus'])
        .where('deleted_at', 'is', null);

      if (tenantId) supplierQuery = supplierQuery.where('tenant_id', '=', tenantId);
      const suppliers = await supplierQuery.execute();

      let recordsQuery = tx
        .selectFrom('common.compliance_records')
        .select(['id', 'supplier_id as supplierId', 'status', 'expiry_date as expiryDate']);

      if (tenantId) recordsQuery = recordsQuery.where('tenant_id', '=', tenantId);
      const records = await recordsQuery.execute();

      const recordsBySupplier = new Map<string, typeof records>();
      for (const rec of records) {
        const list = recordsBySupplier.get(rec.supplierId) ?? [];
        list.push(rec);
        recordsBySupplier.set(rec.supplierId, list);
      }

      const violations: Array<{
        supplierId: string;
        tenantId: string;
        name: string;
        storedStatus: string;
        computedStatus: string;
      }> = [];

      for (const sup of suppliers) {
        const supplierRecords = recordsBySupplier.get(sup.id) ?? [];
        let computedStatus: 'compliant' | 'expiring' | 'non_compliant' = 'compliant';

        if (supplierRecords.length === 0) {
          computedStatus = 'non_compliant';
        } else {
          for (const rec of supplierRecords) {
            if (rec.status !== 'verified' || (rec.expiryDate && rec.expiryDate < today)) {
              computedStatus = 'non_compliant';
              break;
            }
            if (rec.expiryDate && rec.expiryDate <= warningDate) {
              computedStatus = 'expiring';
            }
          }
        }

        if (sup.storedStatus !== computedStatus) {
          violations.push({
            supplierId: sup.id,
            tenantId: sup.tenantId,
            name: sup.name,
            storedStatus: sup.storedStatus,
            computedStatus,
          });
        }
      }

      return {
        id: 'INV-05',
        name: 'Supplier Compliance Sync Guard',
        passed: violations.length === 0,
        violationsCount: violations.length,
        violations,
      };
    });
  }

  /**
   * Runs all 5 integrity invariants and produces an audit report.
   */
  async runAll(tenantId?: string): Promise<InvariantsSummary> {
    const [inv01, inv02, inv03, inv04, inv05] = await Promise.all([
      this.checkInv01Receivables(tenantId),
      this.checkInv02TrialBalance(tenantId),
      this.checkInv03AuditHashChain(tenantId),
      this.checkInv04WorkOrderEvidence(tenantId),
      this.checkInv05SupplierCompliance(tenantId),
    ]);

    const checks = [inv01, inv02, inv03, inv04, inv05];
    const failed = checks.filter((c) => !c.passed);

    return {
      timestamp: new Date().toISOString(),
      passed: failed.length === 0,
      totalChecks: checks.length,
      passedChecks: checks.length - failed.length,
      failedChecks: failed.length,
      results: {
        'INV-01': inv01,
        'INV-02': inv02,
        'INV-03': inv03,
        'INV-04': inv04,
        'INV-05': inv05,
      },
    };
  }
}
