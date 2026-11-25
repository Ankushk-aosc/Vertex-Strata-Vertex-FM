import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { renderTextPdf } from '../../core/pdf';
import { type Tx } from '../../core/request-context';
import { ageCharges } from '../domain/receivables';

export interface AgedDebtorRow {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  ownerName: string;
  chargeGroup: 'Levy' | 'Sundry';
  debtorLevel: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days91plus: number;
  totalCents: number;
}

@Injectable()
export class StrataReportsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  /** RPT-ST-01 Aged Debtors report (EV-028). */
  async agedDebtors(schemeId: string, opts: { asAt?: string; excludeUnpresented?: boolean } = {}) {
    const scheme = await this.tx.selectFrom('strata.schemes').select(['id', 'name', 'registration_no', 'address']).where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');

    const tenant = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const asAt = opts.asAt ?? localDate(this.clock.now(), tenant?.timezone ?? 'Australia/Brisbane');
    const currency = ((tenant?.currency as string) ?? 'AUD').trim();
    const excludeUnpresented = opts.excludeUnpresented ?? true;

    const lots = await this.tx.selectFrom('strata.lots').select(['id', 'lot_number', 'unit_label']).where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).orderBy(sql`lot_number::int`).execute();
    const charges = await this.tx
      .selectFrom('strata.charges')
      .select(['lot_id', 'type', 'outstanding_cents', 'due_date'])
      .where('scheme_id', '=', schemeId)
      .where('lot_id', 'is not', null)
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void'])
      .execute();

    const cases = await this.tx.selectFrom('strata.arrears_cases').select(['lot_id', 'level']).execute();
    const levelByLot = new Map(cases.map((c) => [c.lot_id as string, Number(c.level)]));

    const ownerships = await this.tx
      .selectFrom('strata.ownerships as o')
      .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
      .select(['o.lot_id', 'o.is_primary', 'c.first_name', 'c.last_name', 'c.company_name'])
      .where('o.valid_from', '<=', asAt)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
      .execute();

    const ownerByLot = new Map<string, string>();
    for (const o of ownerships) {
      const name = (o.company_name as string | null) ?? ([o.first_name, o.last_name].filter(Boolean).join(' ') || 'Owner');
      if (o.is_primary || !ownerByLot.has(o.lot_id as string)) ownerByLot.set(o.lot_id as string, name);
    }

    const rows: AgedDebtorRow[] = [];
    for (const lot of lots) {
      const lotCharges = charges.filter((c) => c.lot_id === lot.id);
      for (const group of ['Levy', 'Sundry'] as const) {
        const subset = lotCharges.filter((c) => (group === 'Levy' ? c.type === 'levy' : c.type !== 'levy'));
        if (!subset.length) continue;
        const aged = ageCharges(
          subset.map((c) => ({
            dueDate: c.due_date instanceof Date ? c.due_date.toISOString().slice(0, 10) : String(c.due_date),
            outstandingCents: Number(c.outstanding_cents),
          })),
          asAt,
        );
        if (aged.totalOverdue <= 0) continue;
        rows.push({
          lotId: lot.id as string,
          lotNumber: String(lot.lot_number),
          unitLabel: (lot.unit_label as string | null) ?? null,
          ownerName: ownerByLot.get(lot.id as string) ?? 'Unknown Owner',
          chargeGroup: group,
          debtorLevel: levelByLot.get(lot.id as string) ?? 0,
          days1to30: aged.days1to30,
          days31to60: aged.days31to60,
          days61to90: aged.days61to90,
          days91plus: aged.days91plus,
          totalCents: aged.totalOverdue,
        });
      }
    }

    const sum = (list: readonly AgedDebtorRow[]) => ({
      days1to30: list.reduce((s, r) => s + r.days1to30, 0),
      days31to60: list.reduce((s, r) => s + r.days31to60, 0),
      days61to90: list.reduce((s, r) => s + r.days61to90, 0),
      days91plus: list.reduce((s, r) => s + r.days91plus, 0),
      totalCents: list.reduce((s, r) => s + r.totalCents, 0),
    });

    const levyRows = rows.filter((r) => r.chargeGroup === 'Levy');
    const sundryRows = rows.filter((r) => r.chargeGroup === 'Sundry');

    return {
      schemeId: scheme.id,
      schemeName: scheme.name,
      registrationNo: scheme.registration_no,
      asAt,
      currency,
      excludeUnpresented,
      note: 'This report is gross of GST',
      levyRows,
      levyTotal: sum(levyRows),
      sundryRows,
      sundryTotal: sum(sundryRows),
      grandTotal: sum(rows),
    };
  }

  agedDebtorsCsv(report: Awaited<ReturnType<StrataReportsService['agedDebtors']>>): string {
    const header = 'group,lot_number,unit,owner,debtor_level,1_30_cents,31_60_cents,61_90_cents,91_plus_cents,total_cents';
    const lines = [...report.levyRows, ...report.sundryRows].map((r) => [r.chargeGroup, r.lotNumber, r.unitLabel ?? '', `"${r.ownerName.replace(/"/g, '""')}"`, r.debtorLevel, r.days1to30, r.days31to60, r.days61to90, r.days91plus, r.totalCents].join(','));
    return [header, ...lines].join('\n');
  }

  agedDebtorsPdf(report: Awaited<ReturnType<StrataReportsService['agedDebtors']>>): Buffer {
    const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
    const lines = [
      `${report.schemeName} (${report.registrationNo})`,
      `AGED DEBTORS as at ${report.asAt}${report.excludeUnpresented ? ' (Excludes Unpresented Transactions)' : ''}`,
      report.note,
      '--------------------------------------------------------------------------------',
      'Lot | Unit | Owner | Group | Lvl | 1-30 | 31-60 | 61-90 | 91+ | Total',
      ...[...report.levyRows, ...report.sundryRows].map((r) => `${r.lotNumber} | ${r.unitLabel ?? '-'} | ${r.ownerName} | ${r.chargeGroup} | L${r.debtorLevel} | ${fmt(r.days1to30)} | ${fmt(r.days31to60)} | ${fmt(r.days61to90)} | ${fmt(r.days91plus)} | ${fmt(r.totalCents)}`),
      '--------------------------------------------------------------------------------',
      `Levy Total: ${fmt(report.levyTotal.totalCents)}  |  Sundry Total: ${fmt(report.sundryTotal.totalCents)}`,
      `Grand Total: ${fmt(report.grandTotal.totalCents)} (${report.currency})`,
    ];
    return renderTextPdf(`Aged Debtors - ${report.schemeName}`, lines);
  }

  /** DB-ST-01 Strata dashboard KPIs (KPI-ST-01/02/03/05/09/10). */
  async dashboard(opts: { schemeId?: string; asAt?: string } = {}) {
    if (opts.schemeId) {
      const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', opts.schemeId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!scheme) throw Errors.notFound('Scheme not found');
    }

    const tenant = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const asAt = opts.asAt ?? localDate(this.clock.now(), tenant?.timezone ?? 'Australia/Brisbane');
    const currency = ((tenant?.currency as string) ?? 'AUD').trim();

    let chargesQ = this.tx
      .selectFrom('strata.charges')
      .select(['scheme_id', 'lot_id', 'outstanding_cents', 'due_date'])
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void']);
    if (opts.schemeId) chargesQ = chargesQ.where('scheme_id', '=', opts.schemeId);
    const openCharges = await chargesQ.execute();

    const aged = ageCharges(
      openCharges.map((c) => ({
        dueDate: c.due_date instanceof Date ? c.due_date.toISOString().slice(0, 10) : String(c.due_date),
        outstandingCents: Number(c.outstanding_cents),
      })),
      asAt,
    );

    const overdueLotIds = new Set(openCharges.filter((c) => (c.due_date instanceof Date ? c.due_date.toISOString().slice(0, 10) : String(c.due_date)) < asAt && c.lot_id).map((c) => c.lot_id as string));

    let lotsQ = this.tx.selectFrom('strata.lots').select('id').where('deleted_at', 'is', null);
    if (opts.schemeId) lotsQ = lotsQ.where('scheme_id', '=', opts.schemeId);
    const totalLots = (await lotsQ.execute()).length;
    const paidLots = Math.max(0, totalLots - overdueLotIds.size);
    const paidInFullPct = totalLots > 0 ? Number(((paidLots / totalLots) * 100).toFixed(1)) : 100;

    // KPI-ST-05: Trust cash (GL 1000 debit - credit)
    let cashQ = this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .select([sql<string>`COALESCE(SUM(l.debit_cents - l.credit_cents), 0)`.as('cash_cents')])
      .where('a.code', '=', '1000');
    if (opts.schemeId) cashQ = cashQ.where('l.scheme_id', '=', opts.schemeId);
    const cashRow = await cashQ.executeTakeFirst();
    const trustCashCents = Number(cashRow?.cash_cents ?? 0);

    // KPI-ST-09: Invoices awaiting approval
    let invQ = this.tx.selectFrom('strata.supplier_invoices').select(['amount_cents']).where('status', '=', 'pending_approval');
    if (opts.schemeId) invQ = invQ.where('scheme_id', '=', opts.schemeId);
    const pendingInvs = await invQ.execute();

    // KPI-ST-10: Unreconciled bank lines
    let bankQ = this.tx
      .selectFrom('strata.bank_transactions as t')
      .innerJoin('strata.bank_accounts as b', 'b.id', 't.bank_account_id')
      .select(['t.id'])
      .where('t.status', 'in', ['unmatched', 'suggested']);
    if (opts.schemeId) bankQ = bankQ.where('b.scheme_id', '=', opts.schemeId);
    const unreconciledBankCount = (await bankQ.execute()).length;

    // Top 10 schemes by overdue arrears
    const schemes = await this.tx.selectFrom('strata.schemes').select(['id', 'name', 'registration_no']).where('deleted_at', 'is', null).execute();
    const arrearsByScheme = new Map<string, number>();
    for (const c of openCharges) {
      const due = c.due_date instanceof Date ? c.due_date.toISOString().slice(0, 10) : String(c.due_date);
      if (due < asAt) {
        const sid = c.scheme_id as string;
        arrearsByScheme.set(sid, (arrearsByScheme.get(sid) ?? 0) + Number(c.outstanding_cents));
      }
    }
    const topSchemesByArrears = schemes
      .filter((s) => !opts.schemeId || s.id === opts.schemeId)
      .map((s) => ({ schemeId: s.id, name: s.name, registrationNo: s.registration_no, arrearsCents: arrearsByScheme.get(s.id as string) ?? 0 }))
      .sort((a, b) => b.arrearsCents - a.arrearsCents)
      .slice(0, 10);

    return {
      asAt,
      currency,
      kpis: {
        arrearsTotalCents: aged.totalOverdue,
        arrearsBuckets: { days1to30: aged.days1to30, days31to60: aged.days31to60, days61to90: aged.days61to90, days91plus: aged.days91plus },
        paidInFullPct,
        paidLots,
        totalLots,
        trustCashCents,
        pendingInvoicesCount: pendingInvs.length,
        pendingInvoicesCents: pendingInvs.reduce((s, i) => s + Number(i.amount_cents), 0),
        unreconciledBankCount,
      },
      topSchemesByArrears,
    };
  }
}
