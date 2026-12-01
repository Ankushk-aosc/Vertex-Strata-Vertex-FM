/**
 * Strata reports (VX-070; docs/11-reporting/REPORT_SPECIFICATION.md RPT-ST-01, KPI_CATALOG.md KPI-ST-01/02/03/05/09/10).
 *
 * Aged Debtors (RPT-ST-01, EV-028 layout, own styling):
 * - Open lot charges, aged from their due date into 1–30 / 31–60 / 61–90 / 91+ days at `asAt`.
 * - Grouped by Type: "Levy" = charges posted to 1200 Levies receivable (levies and penalty interest), "Sundry" =
 *   charges posted to 1210 Sundry receivable (sundry charges and fees). Grouping by receivable account is INFERRED,
 *   so each group total can be checked against the ledger (FIN-10).
 * - Columns: Building/Floor/Lot No. · Unit · Name · Type · Debtor Level · the four buckets · Total; group totals,
 *   grand total, "This report is gross of GST", and a footer with report name, scheme, printed date and page x of y.
 * - "Excludes Unpresented Transactions" (default on) is printed as the spec says, but what it should filter is not
 *   specified anywhere (UNKNOWN), so it changes no figures yet (flagged).
 *
 * Dashboard KPIs: arrears total and buckets (KPI-ST-01/02, from open charges), paid-in-full % (KPI-ST-03),
 * trust cash = Σ ledger 1000, also per fund (KPI-ST-05; receipt cash lines carry no fund, so most cash is reported as
 * unassigned — flagged), invoices awaiting approval (KPI-ST-09), unreconciled bank lines (KPI-ST-10).
 *
 * Both are limited to schemes the caller can reach for strata.report.run; a named scheme outside it is 404.
 */
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { csvCell, csvQuoted } from '../../core/csv';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { renderTextPdf } from '../../core/pdf';
import { type Tx, currentContext } from '../../core/request-context';
import { ageCharges } from '../domain/receivables';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export type ChargeGroup = 'Levy' | 'Sundry';
/** Charge type → report group, following the receivable account each type posts to. */
export const CHARGE_GROUP: Record<string, ChargeGroup> = { levy: 'Levy', penalty: 'Levy', sundry: 'Sundry', fee: 'Sundry' };

export interface AgedDebtorRow {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  buildingName: string | null;
  floorLabel: string | null;
  /** "Building/Floor/Lot No." as printed; a missing part prints as "-". */
  location: string;
  ownerName: string;
  chargeGroup: ChargeGroup;
  debtorLevel: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days91plus: number;
  totalCents: number;
}

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

/**
 * FE-06 scheme health on the dashboard, by the share of the scheme's lots with an overdue charge: up to 5 % healthy,
 * up to 15 % attention, above that critical. The thresholds are a default used, not signed off (product owner).
 */
export const HEALTH_ATTENTION_PCT = 5;
export const HEALTH_CRITICAL_PCT = 15;
export function schemeHealth(lotsInArrears: number, totalLots: number): 'healthy' | 'attention' | 'critical' {
  if (totalLots <= 0) return 'healthy';
  const pct = (lotsInArrears / totalLots) * 100;
  return pct > HEALTH_CRITICAL_PCT ? 'critical' : pct > HEALTH_ATTENTION_PCT ? 'attention' : 'healthy';
}

/** The `count` calendar months ending with the month of `asAt` (YYYY-MM-DD), oldest first, as YYYY-MM. */
export function monthsEnding(asAt: string, count: number): string[] {
  const y = Number(asAt.slice(0, 4));
  const m = Number(asAt.slice(5, 7)) - 1;
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - i, 1)).toISOString().slice(0, 7));
  return out;
}

/** Months of history in the dashboard series (the screen shows the last 6, 12 or 24). */
export const DASHBOARD_MONTHS = 24;

const naturalLot = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

export const AGED_DEBTORS_COLUMNS = ['Building/Floor/Lot No.', 'Unit', 'Name', 'Type', 'Debtor Level', '1 to 30 days', '31 to 60 days', '61 to 90 days', '91+ days (From Due Date)', 'Total'] as const;

@Injectable()
export class StrataReportsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    return { timezone: (t?.timezone as string | undefined) ?? 'Australia/Brisbane', currency: ((t?.currency as string) ?? 'AUD').trim() };
  }

  /** Schemes the caller can reach for strata.report.run (all of them for the worker). */
  private reachableSchemes() {
    const scope = scopeOf(currentContext()?.principal, 'strata.report.run');
    return this.tx
      .selectFrom('strata.schemes')
      .selectAll()
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }));
  }

  /** RPT-ST-01 Aged Debtors report (EV-028). */
  async agedDebtors(schemeId: string, opts: { asAt?: string; excludeUnpresented?: boolean } = {}) {
    const scheme = (await this.reachableSchemes().where('id', '=', schemeId).executeTakeFirst()) as Row | undefined;
    if (!scheme) throw Errors.notFound('Scheme not found');

    const tenant = await this.tenant();
    const asAt = opts.asAt ?? localDate(this.clock.now(), tenant.timezone);
    const excludeUnpresented = opts.excludeUnpresented ?? true;

    const lots = (
      await this.tx
        .selectFrom('strata.lots as l')
        .leftJoin('strata.buildings as b', 'b.id', 'l.building_id')
        .select(['l.id', 'l.lot_number', 'l.unit_label', 'l.floor_label', 'b.name as building_name'])
        .where('l.scheme_id', '=', schemeId)
        .where('l.deleted_at', 'is', null)
        .execute()
    ).sort((a, b) => naturalLot(String(a.lot_number), String(b.lot_number)));

    const charges = await this.tx
      .selectFrom('strata.charges')
      .select(['lot_id', 'type', 'outstanding_cents', 'due_date'])
      .where('scheme_id', '=', schemeId)
      .where('lot_id', 'is not', null)
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void'])
      .execute();

    const lotIds = lots.map((l) => l.id as string);
    const cases = lotIds.length ? await this.tx.selectFrom('strata.arrears_cases').select(['lot_id', 'level']).where('lot_id', 'in', lotIds).execute() : [];
    const levelByLot = new Map(cases.map((c) => [c.lot_id as string, Number(c.level)]));

    const ownerships = lotIds.length
      ? await this.tx
          .selectFrom('strata.ownerships as o')
          .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
          .select(['o.lot_id', 'o.is_primary', 'c.first_name', 'c.last_name', 'c.company_name'])
          .where('o.lot_id', 'in', lotIds)
          .where('o.valid_from', '<=', asAt)
          .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
          .execute()
      : [];
    const ownerByLot = new Map<string, string>();
    for (const o of ownerships) {
      const name = (o.company_name as string | null) ?? ([o.first_name, o.last_name].filter(Boolean).join(' ') || 'Owner');
      if (o.is_primary || !ownerByLot.has(o.lot_id as string)) ownerByLot.set(o.lot_id as string, name);
    }

    const rows: AgedDebtorRow[] = [];
    for (const lot of lots) {
      const lotCharges = charges.filter((c) => c.lot_id === lot.id);
      for (const group of ['Levy', 'Sundry'] as const) {
        const subset = lotCharges.filter((c) => (CHARGE_GROUP[c.type as string] ?? 'Sundry') === group);
        if (!subset.length) continue;
        const aged = ageCharges(subset.map((c) => ({ dueDate: iso(c.due_date), outstandingCents: Number(c.outstanding_cents) })), asAt);
        if (aged.totalOverdue <= 0) continue;
        const buildingName = (lot.building_name as string | null) ?? null;
        const floorLabel = (lot.floor_label as string | null) ?? null;
        rows.push({
          lotId: lot.id as string,
          lotNumber: String(lot.lot_number),
          unitLabel: (lot.unit_label as string | null) ?? null,
          buildingName,
          floorLabel,
          location: `${buildingName ?? '-'}/${floorLabel ?? '-'}/${lot.lot_number}`,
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
    // jsonb does not keep key order, so the parts are read by name.
    const a = (scheme.address ?? {}) as Record<string, unknown>;
    const address = ['line1', 'line2', 'suburb', 'state', 'postcode'].map((k) => a[k]).filter((v): v is string => typeof v === 'string' && v.length > 0).join(', ');

    return {
      schemeId: scheme.id as string,
      schemeName: scheme.name as string,
      registrationNo: scheme.registration_no as string,
      address,
      asAt,
      printedAt: localDate(this.clock.now(), tenant.timezone),
      currency: tenant.currency,
      excludeUnpresented,
      note: 'This report is gross of GST',
      columns: [...AGED_DEBTORS_COLUMNS],
      levyRows,
      levyTotal: sum(levyRows),
      sundryRows,
      sundryTotal: sum(sundryRows),
      grandTotal: sum(rows),
    };
  }

  agedDebtorsCsv(report: Awaited<ReturnType<StrataReportsService['agedDebtors']>>): string {
    // Names, building, floor, lot and unit are typed by users: neutralised so a spreadsheet never runs them as a
    // formula (QA-337, CSV injection). The quoted columns keep their existing always-quoted format.
    const header = 'group,building,floor,lot_number,unit,owner,debtor_level,1_30_cents,31_60_cents,61_90_cents,91_plus_cents,total_cents';
    const lines = [...report.levyRows, ...report.sundryRows].map((r) =>
      [csvCell(r.chargeGroup), csvQuoted(r.buildingName), csvQuoted(r.floorLabel), csvCell(r.lotNumber), csvCell(r.unitLabel), csvQuoted(r.ownerName), csvCell(r.debtorLevel), r.days1to30, r.days31to60, r.days61to90, r.days91plus, r.totalCents].join(','),
    );
    return [header, ...lines].join('\n');
  }

  agedDebtorsPdf(report: Awaited<ReturnType<StrataReportsService['agedDebtors']>>): Buffer {
    const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
    const amounts = (t: { days1to30: number; days31to60: number; days61to90: number; days91plus: number; totalCents: number }) => [fmt(t.days1to30), fmt(t.days31to60), fmt(t.days61to90), fmt(t.days91plus), fmt(t.totalCents)].join(' | ');
    const rule = '--------------------------------------------------------------------------------';
    const group = (name: ChargeGroup, rows: AgedDebtorRow[], total: Parameters<typeof amounts>[0]) =>
      rows.length ? [name, ...rows.map((r) => `${r.location} | ${r.unitLabel ?? '-'} | ${r.ownerName} | ${r.chargeGroup} | L${r.debtorLevel} | ${amounts(r)}`), `${name} Total | ${amounts(total)}`, ''] : [];
    const lines = [
      `${report.schemeName} ${report.registrationNo}`,
      ...(report.address ? [report.address] : []),
      'AGED DEBTORS',
      `as at ${report.asAt}${report.excludeUnpresented ? ' (Excludes Unpresented Transactions)' : ''}`,
      rule,
      report.columns.join(' | '),
      rule,
      ...group('Levy', report.levyRows, report.levyTotal),
      ...group('Sundry', report.sundryRows, report.sundryTotal),
      rule,
      `Grand Total | ${amounts(report.grandTotal)} (${report.currency})`,
      report.note,
    ];
    return renderTextPdf(`Aged Debtors - ${report.schemeName}`, lines, { footer: `Aged Debtors - ${report.schemeName} ${report.registrationNo} - Printed ${report.printedAt}` });
  }

  /** DB-ST-01 Strata dashboard KPIs (KPI-ST-01/02/03/05/09/10) over the reachable schemes, or one of them. */
  async dashboard(opts: { schemeId?: string; asAt?: string } = {}) {
    let schemesQ = this.reachableSchemes();
    if (opts.schemeId) schemesQ = schemesQ.where('id', '=', opts.schemeId);
    const schemes = (await schemesQ.execute()) as Row[];
    if (opts.schemeId && !schemes.length) throw Errors.notFound('Scheme not found');
    const schemeIds = schemes.map((s) => s.id as string);

    const tenant = await this.tenant();
    const asAt = opts.asAt ?? localDate(this.clock.now(), tenant.timezone);
    const none = ['00000000-0000-0000-0000-000000000000'];
    const ids = schemeIds.length ? schemeIds : none;

    const openCharges = await this.tx
      .selectFrom('strata.charges')
      .select(['scheme_id', 'lot_id', 'outstanding_cents', 'due_date'])
      .where('scheme_id', 'in', ids)
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void'])
      .execute();
    const aged = ageCharges(openCharges.map((c) => ({ dueDate: iso(c.due_date), outstandingCents: Number(c.outstanding_cents) })), asAt);
    const overdue = openCharges.filter((c) => iso(c.due_date) < asAt);
    const overdueLotIds = new Set(overdue.filter((c) => c.lot_id).map((c) => c.lot_id as string));

    const totalLots = Number((await this.tx.selectFrom('strata.lots').select(sql<string>`count(*)`.as('n')).where('scheme_id', 'in', ids).where('deleted_at', 'is', null).executeTakeFirst())?.n ?? 0);
    const paidLots = Math.max(0, totalLots - overdueLotIds.size);
    const paidInFullPct = totalLots > 0 ? Number(((paidLots / totalLots) * 100).toFixed(1)) : 100;

    // KPI-ST-05: trust cash = Σ (DR − CR) on 1000, in total and per fund.
    const cash = await this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .leftJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .select(['f.type as fund', sql<string>`COALESCE(SUM(l.debit_cents - l.credit_cents), 0)`.as('cents')])
      .where('a.code', '=', '1000')
      .where('l.scheme_id', 'in', ids)
      .groupBy('f.type')
      .execute();
    const trustCashCents = cash.reduce((s, r) => s + Number(r.cents), 0);
    const trustCashByFund = { admin: 0, capitalWorks: 0, unassigned: 0 };
    for (const r of cash) {
      if (r.fund === 'admin') trustCashByFund.admin += Number(r.cents);
      else if (r.fund === 'capital_works') trustCashByFund.capitalWorks += Number(r.cents);
      else trustCashByFund.unassigned += Number(r.cents);
    }

    // KPI-ST-09: invoices awaiting approval.
    const pendingInvs = await this.tx.selectFrom('strata.supplier_invoices').select(['amount_cents']).where('status', '=', 'pending_approval').where('scheme_id', 'in', ids).execute();

    // KPI-ST-10: unreconciled bank lines.
    const unreconciledBankCount = Number(
      (
        await this.tx
          .selectFrom('strata.bank_transactions as t')
          .innerJoin('strata.bank_accounts as b', 'b.id', 't.bank_account_id')
          .select(sql<string>`count(*)`.as('n'))
          .where('t.status', 'in', ['unmatched', 'suggested'])
          .where('b.scheme_id', 'in', ids)
          .executeTakeFirst()
      )?.n ?? 0,
    );

    const arrearsByScheme = new Map<string, number>();
    for (const c of overdue) arrearsByScheme.set(c.scheme_id as string, (arrearsByScheme.get(c.scheme_id as string) ?? 0) + Number(c.outstanding_cents));
    const topSchemesByArrears = schemes
      .map((s) => ({ schemeId: s.id as string, name: s.name as string, registrationNo: s.registration_no as string, arrearsCents: arrearsByScheme.get(s.id as string) ?? 0 }))
      .sort((a, b) => b.arrearsCents - a.arrearsCents)
      .slice(0, 10);

    // FE-06: owners, per-scheme health and the monthly charged/collected series. Read-only.
    const ownersRow = await this.tx
      .selectFrom('strata.ownerships as o')
      .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
      .select(sql<string>`count(DISTINCT o.contact_id)`.as('n'))
      .where('l.scheme_id', 'in', ids)
      .where('l.deleted_at', 'is', null)
      .where('o.valid_from', '<=', asAt)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
      .executeTakeFirst();
    const totalOwners = Number(ownersRow?.n ?? 0);
    const lotsByScheme = await this.tx.selectFrom('strata.lots').select(['scheme_id', sql<string>`count(*)`.as('n')]).where('scheme_id', 'in', ids).where('deleted_at', 'is', null).groupBy('scheme_id').execute();
    const occupiedByScheme = await this.tx
      .selectFrom('strata.occupancies as o')
      .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
      .select(['l.scheme_id', sql<string>`count(DISTINCT o.lot_id)`.as('n')])
      .where('l.scheme_id', 'in', ids)
      .where('l.deleted_at', 'is', null)
      .where('o.valid_from', '<=', asAt)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
      .groupBy('l.scheme_id')
      .execute();
    const lotCount = new Map(lotsByScheme.map((r) => [r.scheme_id as string, Number(r.n)]));
    const occupiedCount = new Map(occupiedByScheme.map((r) => [r.scheme_id as string, Number(r.n)]));
    const outstandingByScheme = new Map<string, number>();
    for (const c of openCharges) outstandingByScheme.set(c.scheme_id as string, (outstandingByScheme.get(c.scheme_id as string) ?? 0) + Number(c.outstanding_cents));
    const arrearsLotsByScheme = new Map<string, Set<string>>();
    for (const c of overdue) {
      if (!c.lot_id) continue;
      const set = arrearsLotsByScheme.get(c.scheme_id as string) ?? new Set<string>();
      set.add(c.lot_id as string);
      arrearsLotsByScheme.set(c.scheme_id as string, set);
    }
    const schemeRows = schemes
      .map((s) => {
        const id = s.id as string;
        const lots = lotCount.get(id) ?? 0;
        const lotsInArrears = arrearsLotsByScheme.get(id)?.size ?? 0;
        const address = (s.address ?? null) as Record<string, unknown> | null;
        return {
          schemeId: id,
          name: s.name as string,
          registrationNo: s.registration_no as string,
          suburb: typeof address?.suburb === 'string' ? address.suburb : null,
          totalLots: lots,
          occupiedLots: occupiedCount.get(id) ?? 0,
          lotsInArrears,
          outstandingCents: outstandingByScheme.get(id) ?? 0,
          arrearsCents: arrearsByScheme.get(id) ?? 0,
          health: schemeHealth(lotsInArrears, lots),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const health = { healthy: 0, attention: 0, critical: 0 };
    for (const r of schemeRows) health[r.health] += 1;

    // Charged = charges falling due in the month (not void). Collected = receipts received in the month that stand
    // (succeeded or reconciled; reversed, refunded, failed and pending receipts are left out).
    const months = monthsEnding(asAt, DASHBOARD_MONTHS);
    const from = `${months[0]}-01`;
    const charged = await this.tx
      .selectFrom('strata.charges')
      .select([sql<string>`to_char(due_date, 'YYYY-MM')`.as('m'), sql<string>`COALESCE(SUM(amount_cents), 0)`.as('cents')])
      .where('scheme_id', 'in', ids)
      .where('status', '!=', 'void')
      .where('due_date', '>=', from)
      .where('due_date', '<=', asAt)
      .groupBy(sql`to_char(due_date, 'YYYY-MM')`)
      .execute();
    const collected = await this.tx
      .selectFrom('strata.payments')
      .select([sql<string>`to_char(received_at, 'YYYY-MM')`.as('m'), sql<string>`COALESCE(SUM(amount_cents), 0)`.as('cents')])
      .where('scheme_id', 'in', ids)
      .where('status', 'in', ['succeeded', 'reconciled'])
      .where('received_at', '>=', from)
      .where('received_at', '<=', asAt)
      .groupBy(sql`to_char(received_at, 'YYYY-MM')`)
      .execute();
    const chargedBy = new Map(charged.map((r) => [r.m, Number(r.cents)]));
    const collectedBy = new Map(collected.map((r) => [r.m, Number(r.cents)]));
    const monthly = months.map((m) => ({ month: m, chargedCents: chargedBy.get(m) ?? 0, collectedCents: collectedBy.get(m) ?? 0 }));

    return {
      asAt,
      currency: tenant.currency,
      kpis: {
        arrearsTotalCents: aged.totalOverdue,
        arrearsBuckets: { days1to30: aged.days1to30, days31to60: aged.days31to60, days61to90: aged.days61to90, days91plus: aged.days91plus },
        paidInFullPct,
        paidLots,
        totalLots,
        trustCashCents,
        trustCashByFund,
        pendingInvoicesCount: pendingInvs.length,
        pendingInvoicesCents: pendingInvs.reduce((s, i) => s + Number(i.amount_cents), 0),
        unreconciledBankCount,
        totalOwners,
        totalSchemes: schemeRows.length,
      },
      topSchemesByArrears,
      schemes: schemeRows,
      health,
      monthly,
    };
  }
}
