import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { type ComplianceRecordFact, type ComplianceTypeDef, evaluateCompliance } from '../common/suppliers/compliance';
import { CLOCK, type Clock } from '../core/clock';
import { DB, TenantTransaction } from '../core/database';
import type { Db, Tx } from '../core/request-context';
import { AuditService } from './audit.service';

export const INVARIANTS_JOB = 'platform-invariants';

export interface InvariantCheck {
  id: 'INV-01' | 'INV-02' | 'INV-03' | 'INV-04' | 'INV-05';
  ok: boolean;
  violations: number;
  detail?: string;
}

export interface TenantInvariantReport {
  tenantId: string;
  ok: boolean;
  checks: InvariantCheck[];
}

/**
 * Nightly data-integrity invariants job (VX-012; docs/06-database/DATA_GOVERNANCE.md INV-01..05):
 *  - INV-01: Σ charges.outstanding_cents per lot = receivable sub-ledger (1200/1210) − credits (2100)
 *  - INV-02: Trial balance per scheme sums to zero
 *  - INV-03: Audit hash chain valid per tenant
 *  - INV-04: No work order closed/verified without completed_at
 *  - INV-05: Stored supplier compliance_status equals recomputation (BR-SUP-01)
 */
@Injectable()
export class InvariantsJob {
  readonly name = INVARIANTS_JOB;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly audit: AuditService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async run(): Promise<{ ok: boolean; tenants: TenantInvariantReport[] }> {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', 'in', ['active', 'suspended']).execute();
    const reports: TenantInvariantReport[] = [];
    for (const t of tenants) {
      reports.push(await this.runForTenant(t.id));
    }
    return { ok: reports.every((r) => r.ok), tenants: reports };
  }

  async runForTenant(tenantId: string): Promise<TenantInvariantReport> {
    const checks = await this.tenantTx.run(
      async (tx) => {
        const inv1 = await this.checkInv01(tx);
        const inv2 = await this.checkInv02(tx);
        const inv3 = await this.checkInv03(tenantId);
        const inv4 = await this.checkInv04(tx);
        const inv5 = await this.checkInv05(tx, tenantId);
        return [inv1, inv2, inv3, inv4, inv5];
      },
      { tenantId },
    );
    return { tenantId, ok: checks.every((c) => c.ok), checks };
  }

  private async checkInv01(tx: Tx): Promise<InvariantCheck> {
    const res = await sql<{ lot_id: string; charges_net: string; ledger_net: string }>`
      WITH charge_sum AS (
        SELECT lot_id, COALESCE(SUM(outstanding_cents), 0)::bigint AS total
        FROM strata.charges
        WHERE status <> 'void'
        GROUP BY lot_id
      ),
      ledger_sum AS (
        SELECT
          ll.lot_id,
          COALESCE(SUM(
            CASE
              WHEN ga.code IN ('1200', '1210') THEN ll.debit_cents - ll.credit_cents
              WHEN ga.code = '2100' THEN -(ll.credit_cents - ll.debit_cents)
              ELSE 0
            END
          ), 0)::bigint AS total
        FROM strata.ledger_lines ll
        JOIN strata.gl_accounts ga ON ga.id = ll.account_id
        WHERE ll.lot_id IS NOT NULL
        GROUP BY ll.lot_id
      )
      SELECT
        COALESCE(c.lot_id, l.lot_id)::text AS lot_id,
        COALESCE(c.total, 0)::text AS charges_net,
        COALESCE(l.total, 0)::text AS ledger_net
      FROM charge_sum c
      FULL OUTER JOIN ledger_sum l ON l.lot_id = c.lot_id
      WHERE COALESCE(c.total, 0) <> COALESCE(l.total, 0)
    `.execute(tx);
    return {
      id: 'INV-01',
      ok: res.rows.length === 0,
      violations: res.rows.length,
      ...(res.rows.length ? { detail: `Lot(s) out of balance: ${res.rows.map((r) => r.lot_id).slice(0, 5).join(', ')}` } : {}),
    };
  }

  private async checkInv02(tx: Tx): Promise<InvariantCheck> {
    const res = await sql<{ scheme_id: string; net: string }>`
      SELECT scheme_id::text, SUM(debit_cents - credit_cents)::text AS net
      FROM strata.ledger_lines
      GROUP BY scheme_id
      HAVING SUM(debit_cents - credit_cents) <> 0
    `.execute(tx);
    return {
      id: 'INV-02',
      ok: res.rows.length === 0,
      violations: res.rows.length,
      ...(res.rows.length ? { detail: `Unbalanced scheme(s): ${res.rows.map((r) => r.scheme_id).join(', ')}` } : {}),
    };
  }

  private async checkInv03(tenantId: string): Promise<InvariantCheck> {
    const chain = await this.audit.verifyChain(tenantId);
    return {
      id: 'INV-03',
      ok: chain.ok,
      violations: chain.ok ? 0 : 1,
      ...(chain.problem ? { detail: chain.problem } : {}),
    };
  }

  private async checkInv04(tx: Tx): Promise<InvariantCheck> {
    const res = await sql<{ id: string }>`
      SELECT id::text FROM fm.work_orders
      WHERE status IN ('closed', 'verified') AND completed_at IS NULL
    `.execute(tx);
    return {
      id: 'INV-04',
      ok: res.rows.length === 0,
      violations: res.rows.length,
      ...(res.rows.length ? { detail: `Work order(s) missing completed_at: ${res.rows.map((r) => r.id).slice(0, 5).join(', ')}` } : {}),
    };
  }

  private async checkInv05(tx: Tx, tenantId: string): Promise<InvariantCheck> {
    const tenant = await tx.selectFrom('platform.tenants').select('timezone').where('id', '=', tenantId).executeTakeFirst();
    const today = localDate(this.clock.now(), tenant?.timezone ?? 'Australia/Brisbane');
    const typeRows = await tx.selectFrom('common.compliance_types').selectAll().execute();
    const types: ComplianceTypeDef[] = typeRows.map((t) => ({
      id: t.id as string,
      code: t.code as string,
      requiresExpiry: Boolean(t.requires_expiry),
      minCoverCents: t.min_cover_cents == null ? null : Number(t.min_cover_cents),
      appliesToTrades: (t.applies_to_trades ?? null) as string[] | null,
      appliesToPropertyFlags: (t.applies_to_property_flags ?? null) as string[] | null,
    }));

    const suppliers = await tx.selectFrom('common.suppliers').select(['id', 'trades', 'compliance_status']).where('deleted_at', 'is', null).execute();
    const records = await tx.selectFrom('common.compliance_records').selectAll().execute();

    let violations = 0;
    for (const s of suppliers) {
      const sRecs: ComplianceRecordFact[] = records
        .filter((r) => r.supplier_id === s.id)
        .map((r) => ({
          typeId: r.type_id as string,
          status: r.status as ComplianceRecordFact['status'],
          expiryDate: r.expiry_date ? String(r.expiry_date).slice(0, 10) : null,
          coverCents: r.cover_cents == null ? null : Number(r.cover_cents),
        }));
      const expected = evaluateCompliance(types, sRecs, { trades: (s.trades ?? []) as string[], propertyFlags: [], date: today }).status;
      if (s.compliance_status !== expected) violations++;
    }
    return {
      id: 'INV-05',
      ok: violations === 0,
      violations,
      ...(violations ? { detail: `${violations} supplier(s) have stale compliance_status` } : {}),
    };
  }
}
