/**
 * Strata financial and register reports (BACKEND_AUDIT M8; docs/11-reporting/REPORT_SPECIFICATION.md RPT-ST-02..10,
 * TRUST_ACCOUNTING.md "Reports", FR-ST-01/15/30). Aged Debtors (RPT-ST-01) stays in StrataReportsService.
 *
 * Every report is read-only (nothing here posts, builds or changes anything) and returns the common StrataReport
 * shape (report-render.ts), rendered as JSON, CSV or PDF by the controller. Figures come from the trust ledger where
 * the spec says so, so report totals reconcile to the trial balance (RR-10).
 *
 * Access: strata.report.run over the report's scheme (staff; the committee holds it for its scheme, "scheme reports");
 * a scheme outside the caller's reach is 404. The owner statement is one owner's full ledger, so it also needs
 * strata.ledger.read over the whole scheme through a grant that is not the committee's "scheme summary"; otherwise 404.
 *
 * Known limits, printed as notes on the reports concerned:
 * - Receipts post DR 1000 without a fund (LedgerService.receipt), so trust cash is not split by fund; per-fund balance
 *   sheet columns show it as "Unassigned". A real fund split is a ledger change that depends on D-06.
 * - Strata works orders carry no fund or account, so budget vs actual cannot show commitments per budget line; the
 *   scheme's open works orders are totalled in a note.
 * - There are no year-end closing entries, so owners' funds show the accumulated surplus to the "as at" date.
 */
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { GRANTS } from '../../auth/rbac/catalog.generated';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { fiscalYearOf } from '../invoices/invoices.service';
import { LedgerService } from '../ledger/ledger.service';
import type { ReportColumn, ReportRow, ReportSection, StrataReport } from './report-render';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));
const n = (v: unknown) => Number(v ?? 0);
const naturalLot = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
const personName = (c: Row) => (c.company_name as string | null) || [c.first_name, c.last_name].filter(Boolean).join(' ') || '(unnamed)';
const FUND_LABEL: Record<string, string> = { admin: 'Administrative fund', capital_works: 'Capital works fund', other: 'Other fund' };
const fundLabel = (t: string | null | undefined) => (t ? (FUND_LABEL[t] ?? t) : 'Unassigned (no fund)');
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const col = (key: string, label: string, kind: ReportColumn['kind'] = 'text'): ReportColumn => ({ key, label, kind });
const sum = (rows: ReportRow[], key: string) => rows.reduce((s, r) => s + n(r[key]), 0);

function formatAddress(a: unknown): string {
  const x = (a ?? {}) as Record<string, unknown>;
  return ['line1', 'line2', 'suburb', 'state', 'postcode']
    .map((k) => x[k])
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(', ');
}

@Injectable()
export class FinancialReportsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ledger: LedgerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    return { timezone: (t?.timezone as string | undefined) ?? 'Australia/Brisbane', currency: ((t?.currency as string) ?? 'AUD').trim() };
  }

  /** The scheme if the caller can run reports for it; 404 otherwise. */
  private async scheme(schemeId: string) {
    const scope = scopeOf(currentContext()?.principal, 'strata.report.run');
    const s = await this.tx
      .selectFrom('strata.schemes')
      .selectAll()
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }))
      .executeTakeFirst();
    if (!s) throw Errors.notFound('Scheme not found');
    return s as Row;
  }

  private async base(scheme: Row, key: string, title: string, parameters: StrataReport['parameters'], columns: ReportColumn[]): Promise<Omit<StrataReport, 'sections' | 'total' | 'notes'>> {
    const t = await this.tenant();
    return {
      key,
      title,
      schemeId: scheme.id as string,
      schemeName: scheme.name as string,
      registrationNo: scheme.registration_no as string,
      address: formatAddress(scheme.address),
      currency: t.currency,
      printedAt: localDate(this.clock.now(), t.timezone),
      parameters,
      columns,
    };
  }

  private async today() {
    return localDate(this.clock.now(), (await this.tenant()).timezone);
  }

  /** The fiscal year `fiscalYear` of the scheme (year N starts in fy_start_month of N), or the one containing today. */
  private async fiscalYear(scheme: Row, fiscalYear?: number) {
    const fyStart = Number(scheme.fy_start_month);
    if (fiscalYear) return fiscalYearOf(`${fiscalYear}-${String(fyStart).padStart(2, '0')}-01`, fyStart);
    return fiscalYearOf(await this.today(), fyStart);
  }

  /** Current owners' names per lot at `asAt` (primary owner first). */
  private async ownerNames(lotIds: string[], asAt: string) {
    if (!lotIds.length) return new Map<string, string>();
    const rows = await this.tx
      .selectFrom('strata.ownerships as o')
      .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
      .select(['o.lot_id', 'o.is_primary', 'c.first_name', 'c.last_name', 'c.company_name'])
      .where('o.lot_id', 'in', lotIds)
      .where('o.valid_from', '<=', asAt)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
      .orderBy('o.is_primary', 'desc')
      .execute();
    const out = new Map<string, string[]>();
    for (const r of rows) out.set(r.lot_id as string, [...(out.get(r.lot_id as string) ?? []), personName(r as Row)]);
    return new Map([...out].map(([k, v]) => [k, v.join('; ')]));
  }

  // ------------------------------------------------------------------------------------------ RPT-ST-02 levy register

  async levyRegister(schemeId: string, q: { from?: string; to?: string }) {
    const scheme = await this.scheme(schemeId);
    const fy = await this.fiscalYear(scheme);
    const from = q.from ?? fy.start;
    const to = q.to ?? fy.end;
    const charges = await this.tx
      .selectFrom('strata.charges as c')
      .innerJoin('strata.lots as l', 'l.id', 'c.lot_id')
      .leftJoin('strata.funds as f', 'f.id', 'c.fund_id')
      .leftJoin('strata.levy_schedule_items as i', 'i.id', 'c.levy_schedule_item_id')
      .select(['c.id', 'c.lot_id', 'c.description', 'c.amount_cents', 'c.outstanding_cents', 'c.due_date', 'c.status', 'l.lot_number', 'l.unit_label', 'f.type as fund', 'i.instalment'])
      .where('c.scheme_id', '=', schemeId)
      .where('c.type', '=', 'levy')
      .where('c.status', '!=', 'void')
      .where('c.due_date', '>=', from)
      .where('c.due_date', '<=', to)
      .execute();
    const paid = charges.length
      ? new Map(
          (
            await this.tx
              .selectFrom('strata.payment_allocations')
              .select(['charge_id', sql<string>`sum(amount_cents)`.as('paid')])
              .where('charge_id', 'in', charges.map((c) => c.id as string))
              .groupBy('charge_id')
              .execute()
          ).map((p) => [p.charge_id as string, n(p.paid)]),
        )
      : new Map<string, number>();
    const owners = await this.ownerNames([...new Set(charges.map((c) => c.lot_id as string))], to);
    const rows: ReportRow[] = charges
      .sort((a, b) => String(iso(a.due_date)).localeCompare(String(iso(b.due_date))) || naturalLot(String(a.lot_number), String(b.lot_number)) || String(a.fund).localeCompare(String(b.fund)))
      .map((c) => {
        const amount = n(c.amount_cents);
        const p = paid.get(c.id as string) ?? 0;
        const outstanding = n(c.outstanding_cents);
        return {
          lot: String(c.lot_number),
          unit: (c.unit_label as string | null) ?? null,
          owner: owners.get(c.lot_id as string) ?? null,
          fund: fundLabel(c.fund as string | null),
          instalment: c.instalment == null ? null : Number(c.instalment),
          dueDate: iso(c.due_date),
          amount,
          paid: p,
          writtenOff: c.status === 'written_off' ? amount - p - outstanding : 0,
          outstanding,
        };
      });
    const totals = { lot: null, unit: null, owner: null, fund: null, instalment: null, dueDate: null, amount: sum(rows, 'amount'), paid: sum(rows, 'paid'), writtenOff: sum(rows, 'writtenOff'), outstanding: sum(rows, 'outstanding') };
    return {
      ...(await this.base(scheme, 'levy-register', 'Levy register', { from, to }, [
        col('lot', 'Lot'),
        col('unit', 'Unit'),
        col('owner', 'Owner'),
        col('fund', 'Fund'),
        col('instalment', 'Instalment', 'number'),
        col('dueDate', 'Due', 'date'),
        col('amount', 'Levied', 'money'),
        col('paid', 'Paid', 'money'),
        col('writtenOff', 'Written off', 'money'),
        col('outstanding', 'Outstanding', 'money'),
      ])),
      sections: [{ title: null, rows, total: null }],
      total: totals,
      notes: ['Levy charges due in the period; void charges are left out. Paid is the payments allocated to each charge.'],
    } satisfies StrataReport;
  }

  // -------------------------------------------------------------------------------------- RPT-ST-03 owner statement

  /** The owner statement needs strata.ledger.read over the scheme through a grant other than the committee's summary. */
  private canReadStatements(schemeId: string) {
    const p = currentContext()?.principal;
    if (!p) return true;
    return (p.roles ?? []).some((a) => {
      const g = (GRANTS as Record<string, Partial<Record<string, { access: string; note: string | null }>>>)[a.role]?.['strata.ledger.read'];
      if (!g || g.access === 'own' || g.note === 'scheme summary') return false;
      return a.scopeType === 'tenant' || (a.scopeType === 'scheme' && a.scopeId === schemeId);
    });
  }

  async ownerStatement(lotId: string, q: { from?: string; to?: string }) {
    const lot = await this.tx.selectFrom('strata.lots').select(['id', 'scheme_id', 'lot_number', 'unit_label', 'crn']).where('id', '=', lotId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!lot) throw Errors.notFound('Lot not found');
    const scheme = await this.scheme(lot.scheme_id as string).catch(() => {
      throw Errors.notFound('Lot not found');
    });
    if (!this.canReadStatements(lot.scheme_id as string)) throw Errors.notFound('Lot not found');
    const ledger = await this.ledger.lotLedger(lotId, q.from, q.to);
    const owners = await this.ownerNames([lotId], q.to ?? (await this.today()));
    const rows: ReportRow[] = [
      { date: q.from ?? null, type: null, fund: null, description: 'Opening balance', debit: null, credit: null, balance: ledger.openingBalance.amountCents },
      ...ledger.lines.map((l) => ({ date: l.date, type: l.type, fund: l.fund ? fundLabel(l.fund) : null, description: l.description, debit: l.debit.amountCents || null, credit: l.credit.amountCents || null, balance: l.runningBalance.amountCents })),
    ];
    return {
      ...(await this.base(scheme, 'owner-statement', 'Owner statement', { lotId, lot: String(lot.lot_number), unit: (lot.unit_label as string | null) ?? null, owner: owners.get(lotId) ?? null, from: q.from ?? null, to: q.to ?? null, paymentReference: lot.crn as string }, [
        col('date', 'Date', 'date'),
        col('type', 'Type'),
        col('fund', 'Fund'),
        col('description', 'Description'),
        col('debit', 'Debit', 'money'),
        col('credit', 'Credit', 'money'),
        col('balance', 'Balance', 'money'),
      ])),
      sections: [{ title: null, rows, total: { date: null, type: null, fund: null, description: 'Closing balance', debit: sum(rows, 'debit'), credit: sum(rows, 'credit'), balance: ledger.closingBalance.amountCents } }],
      total: null,
      notes: [`Pay using the payment reference ${lot.crn as string}. A positive balance is owed by the owner; a negative balance is a credit.`],
    } satisfies StrataReport;
  }

  // ----------------------------------------------------------------------------------- RPT-ST-04 trial balance

  /** Σ (DR − CR) per account at `asAt` (all postings when omitted), from the ledger. */
  private async accountBalances(schemeId: string, opts: { asAt?: string; from?: string; byFund?: boolean }) {
    let q = this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.journal_entries as e', 'e.id', 'l.journal_entry_id')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .leftJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .select(['a.id as account_id', 'a.code', 'a.name', 'a.type', ...(opts.byFund ? (['f.type as fund'] as const) : []), sql<string>`sum(l.debit_cents)`.as('dr'), sql<string>`sum(l.credit_cents)`.as('cr')])
      .where('l.scheme_id', '=', schemeId);
    if (opts.asAt) q = q.where('e.entry_date', '<=', opts.asAt);
    if (opts.from) q = q.where('e.entry_date', '>=', opts.from);
    q = q.groupBy(['a.id', 'a.code', 'a.name', 'a.type']);
    if (opts.byFund) q = q.groupBy('f.type');
    return (await q.execute()) as Row[];
  }

  async trialBalance(schemeId: string, q: { asAt?: string }) {
    const scheme = await this.scheme(schemeId);
    const asAt = q.asAt ?? (await this.today());
    const accounts = await this.tx.selectFrom('strata.gl_accounts').select(['id', 'code', 'name', 'type']).where('scheme_id', '=', schemeId).orderBy('code').execute();
    const bal = new Map((await this.accountBalances(schemeId, { asAt })).map((r) => [r.account_id as string, n(r.dr) - n(r.cr)]));
    const rows: ReportRow[] = accounts.map((a) => {
      const net = bal.get(a.id as string) ?? 0;
      return { code: a.code as string, account: a.name as string, type: a.type as string, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
    });
    const debit = sum(rows, 'debit');
    const credit = sum(rows, 'credit');
    return {
      ...(await this.base(scheme, 'trial-balance', 'Trial balance', { asAt }, [col('code', 'Account'), col('account', 'Name'), col('type', 'Type'), col('debit', 'Debit', 'money'), col('credit', 'Credit', 'money')])),
      sections: [{ title: null, rows, total: null }],
      total: { code: null, account: null, type: null, debit, credit },
      notes: [debit === credit ? 'Total debits equal total credits.' : `OUT OF BALANCE by ${debit - credit} cents: report this to the trust accountant.`],
    } satisfies StrataReport;
  }

  // ------------------------------------------------------------------------------ RPT-ST-05 income & expenditure

  /** Approved budget lines of the scheme's fiscal year (highest approved version), keyed account:fund. */
  private async budget(schemeId: string, year: number) {
    const b = await this.tx.selectFrom('strata.budgets').select(['id', 'version']).where('scheme_id', '=', schemeId).where('fiscal_year', '=', year).where('status', '=', 'approved').orderBy('version', 'desc').executeTakeFirst();
    if (!b) return { approved: false, lines: [] as Row[] };
    const lines = await this.tx
      .selectFrom('strata.budget_lines as bl')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'bl.account_id')
      .innerJoin('strata.funds as f', 'f.id', 'bl.fund_id')
      .select(['bl.account_id', 'a.code', 'a.name', 'a.type', 'f.type as fund', sql<string>`sum(bl.amount_cents)`.as('cents')])
      .where('bl.budget_id', '=', b.id)
      .groupBy(['bl.account_id', 'a.code', 'a.name', 'a.type', 'f.type'])
      .execute();
    return { approved: true, lines: lines as Row[] };
  }

  /** Actuals and budget per income / expense account and fund in a fiscal year; positive = the account's normal side. */
  private async incomeAndExpense(scheme: Row, fiscalYear?: number) {
    const fy = await this.fiscalYear(scheme, fiscalYear);
    const actual = (await this.accountBalances(scheme.id as string, { from: fy.start, asAt: fy.end, byFund: true })).filter((r) => r.type === 'income' || r.type === 'expense');
    const budget = await this.budget(scheme.id as string, fy.year);
    const key = (account: string, fund: string | null) => `${account}:${fund ?? ''}`;
    const lines = new Map<string, { code: string; name: string; type: string; fund: string | null; actual: number; budget: number }>();
    for (const r of actual) {
      const k = key(r.account_id as string, (r.fund as string | null) ?? null);
      const signed = r.type === 'income' ? n(r.cr) - n(r.dr) : n(r.dr) - n(r.cr);
      lines.set(k, { code: r.code as string, name: r.name as string, type: r.type as string, fund: (r.fund as string | null) ?? null, actual: signed, budget: 0 });
    }
    for (const b of budget.lines) {
      if (b.type !== 'income' && b.type !== 'expense') continue;
      const k = key(b.account_id as string, b.fund as string);
      const line = lines.get(k) ?? { code: b.code as string, name: b.name as string, type: b.type as string, fund: b.fund as string, actual: 0, budget: 0 };
      line.budget += n(b.cents);
      lines.set(k, line);
    }
    return { fy, budgetApproved: budget.approved, lines: [...lines.values()].sort((a, b) => a.code.localeCompare(b.code)) };
  }

  async incomeExpenditure(schemeId: string, q: { fiscalYear?: number }) {
    const scheme = await this.scheme(schemeId);
    const { fy, budgetApproved, lines } = await this.incomeAndExpense(scheme, q.fiscalYear);
    const funds = [...new Set(lines.map((l) => l.fund))].sort((a, b) => fundLabel(a).localeCompare(fundLabel(b)));
    const surplus = (rows: typeof lines, k: 'actual' | 'budget') => rows.reduce((s, l) => s + (l.type === 'income' ? l[k] : -l[k]), 0);
    const sections: ReportSection[] = funds.map((fund) => {
      const fl = lines.filter((l) => l.fund === fund);
      const rows: ReportRow[] = fl.map((l) => ({ code: l.code, account: l.name, type: l.type === 'income' ? 'Income' : 'Expense', actual: l.actual, budget: l.budget, variance: l.type === 'income' ? l.actual - l.budget : l.budget - l.actual }));
      const a = surplus(fl, 'actual');
      const b = surplus(fl, 'budget');
      return { title: fundLabel(fund), rows, total: { code: null, account: 'Surplus (deficit)', type: null, actual: a, budget: b, variance: a - b } };
    });
    const a = surplus(lines, 'actual');
    const b = surplus(lines, 'budget');
    return {
      ...(await this.base(scheme, 'income-expenditure', 'Income and expenditure', { fiscalYear: fy.year, from: fy.start, to: fy.end, budgetApproved }, [
        col('code', 'Account'),
        col('account', 'Name'),
        col('type', 'Type'),
        col('actual', 'Actual', 'money'),
        col('budget', 'Budget', 'money'),
        col('variance', 'Variance (favourable +)', 'money'),
      ])),
      sections,
      total: { code: null, account: 'Surplus (deficit), all funds', type: null, actual: a, budget: b, variance: a - b },
      notes: [
        'Actuals are the ledger postings dated in the fiscal year; the budget is the highest approved version for that year.',
        ...(budgetApproved ? [] : ['No approved budget for this fiscal year: budget figures are 0.']),
        'Not a statutory financial statement (out of the POC scope: PRODUCT_SCOPE.md).',
      ],
    } satisfies StrataReport;
  }

  // ---------------------------------------------------------------------------------- RPT-ST-06 balance sheet

  async balanceSheet(schemeId: string, q: { asAt?: string }) {
    const scheme = await this.scheme(schemeId);
    const asAt = q.asAt ?? (await this.today());
    const bal = await this.accountBalances(schemeId, { asAt, byFund: true });
    const FUNDS = ['admin', 'capital_works', 'unassigned'] as const;
    const fundOf = (f: unknown): (typeof FUNDS)[number] => (f === 'admin' || f === 'capital_works' ? f : 'unassigned');
    const blank = () => ({ admin: 0, capital_works: 0, unassigned: 0 });
    const byAccount = new Map<string, { code: string; name: string; type: string; v: ReturnType<typeof blank> }>();
    const surplus = blank();
    for (const r of bal) {
      const fund = fundOf(r.fund);
      const dr = n(r.dr);
      const cr = n(r.cr);
      if (r.type === 'income') surplus[fund] += cr - dr;
      else if (r.type === 'expense') surplus[fund] -= dr - cr;
      else {
        const e = byAccount.get(r.account_id as string) ?? { code: r.code as string, name: r.name as string, type: r.type as string, v: blank() };
        e.v[fund] += r.type === 'asset' ? dr - cr : cr - dr;
        byAccount.set(r.account_id as string, e);
      }
    }
    const toRow = (code: string | null, name: string, v: ReturnType<typeof blank>): ReportRow => ({ code, account: name, admin: v.admin, capitalWorks: v.capital_works, unassigned: v.unassigned, total: v.admin + v.capital_works + v.unassigned });
    const section = (title: string, type: string, extra: ReportRow[] = []): ReportSection => {
      const rows = [...[...byAccount.values()].filter((a) => a.type === type).sort((a, b) => a.code.localeCompare(b.code)).map((a) => toRow(a.code, a.name, a.v)), ...extra];
      return { title, rows, total: { code: null, account: `Total ${title.toLowerCase()}`, admin: sum(rows, 'admin'), capitalWorks: sum(rows, 'capitalWorks'), unassigned: sum(rows, 'unassigned'), total: sum(rows, 'total') } };
    };
    const assets = section('Assets', 'asset');
    const liabilities = section('Liabilities', 'liability');
    const equity = section("Owners' funds", 'equity', [toRow(null, 'Accumulated surplus (income less expenditure to date)', surplus)]);
    const net = n(assets.total!.total) - n(liabilities.total!.total);
    const balanced = net === n(equity.total!.total);
    return {
      ...(await this.base(scheme, 'balance-sheet', 'Balance sheet', { asAt }, [
        col('code', 'Account'),
        col('account', 'Name'),
        col('admin', 'Administrative', 'money'),
        col('capitalWorks', 'Capital works', 'money'),
        col('unassigned', 'Unassigned', 'money'),
        col('total', 'Total', 'money'),
      ])),
      sections: [assets, liabilities, equity],
      total: { code: null, account: 'Net assets (assets less liabilities)', admin: null, capitalWorks: null, unassigned: null, total: net },
      notes: [
        balanced ? "Net assets equal owners' funds." : `Net assets differ from owners' funds by ${net - n(equity.total!.total)} cents: report this to the trust accountant.`,
        'Receipts post to the trust bank account without a fund, so trust cash shows as Unassigned and the per-fund columns do not balance on their own; the Total column does. A per-fund split depends on D-06 (trust accounting rules).',
        'Basic balance sheet, not a statutory financial statement (PRODUCT_SCOPE.md).',
      ],
    } satisfies StrataReport;
  }

  // ------------------------------------------------------------------------------------ RPT-ST-07 budget vs actual

  async budgetVsActual(schemeId: string, q: { fiscalYear?: number }) {
    const scheme = await this.scheme(schemeId);
    const { fy, budgetApproved, lines } = await this.incomeAndExpense(scheme, q.fiscalYear);
    const funds = [...new Set(lines.map((l) => l.fund))].sort((a, b) => fundLabel(a).localeCompare(fundLabel(b)));
    const sections: ReportSection[] = funds.map((fund) => {
      const rows: ReportRow[] = lines
        .filter((l) => l.fund === fund)
        .map((l) => ({ code: l.code, account: l.name, type: l.type === 'income' ? 'Income' : 'Expense', budget: l.budget, actual: l.actual, remaining: l.budget - l.actual, usedPct: l.budget > 0 ? Math.round((l.actual / l.budget) * 1000) / 10 : null }));
      const expense = rows.filter((r) => r.type === 'Expense');
      return { title: fundLabel(fund), rows, total: { code: null, account: 'Expenditure total', type: null, budget: sum(expense, 'budget'), actual: sum(expense, 'actual'), remaining: sum(expense, 'remaining'), usedPct: sum(expense, 'budget') > 0 ? Math.round((sum(expense, 'actual') / sum(expense, 'budget')) * 1000) / 10 : null } };
    });
    const open = await this.tx
      .selectFrom('strata.work_orders')
      .select([sql<number>`count(*)::int`.as('n'), sql<string>`coalesce(sum(approved_amount_cents), 0)`.as('cents')])
      .where('scheme_id', '=', schemeId)
      .where('status', 'in', ['issued', 'accepted', 'completed'])
      .executeTakeFirst();
    const { currency } = await this.tenant();
    return {
      ...(await this.base(scheme, 'budget-vs-actual', 'Budget vs actual', { fiscalYear: fy.year, from: fy.start, to: fy.end, budgetApproved }, [
        col('code', 'Account'),
        col('account', 'Name'),
        col('type', 'Type'),
        col('budget', 'Budget', 'money'),
        col('actual', 'Actual', 'money'),
        col('remaining', 'Remaining', 'money'),
        col('usedPct', 'Used %', 'number'),
      ])),
      sections,
      total: null,
      notes: [
        'Actuals include approved supplier invoices (they post on approval).',
        `Committed: ${n(open?.n)} open works order(s) not yet invoiced, ${currency} ${(n(open?.cents) / 100).toFixed(2)} in total. Works orders carry no fund or account, so they are not shown per budget line.`,
        ...(budgetApproved ? [] : ['No approved budget for this fiscal year: budget figures are 0.']),
      ],
    } satisfies StrataReport;
  }

  // ------------------------------------------------------------------------------- RPT-ST-08 bank reconciliation

  /** The reconciliation as built and stored on the Banking screen (this report never builds one), with open lines. */
  async bankReconciliation(bankAccountId: string, q: { period: string }) {
    const account = await this.tx.selectFrom('strata.bank_accounts').select(['id', 'scheme_id', 'bank', 'bsb', 'account_last4']).where('id', '=', bankAccountId).executeTakeFirst();
    if (!account) throw Errors.notFound('Bank account not found');
    const scheme = await this.scheme(account.scheme_id as string).catch(() => {
      throw Errors.notFound('Bank account not found');
    });
    const month = `${q.period.slice(0, 7)}-01`;
    const rec = await this.tx.selectFrom('strata.reconciliations').selectAll().where('bank_account_id', '=', bankAccountId).where('period', '=', month).executeTakeFirst();
    if (!rec) throw Errors.notFound('No reconciliation for that month yet: build it on the Banking screen first');
    const open = await this.tx
      .selectFrom('strata.bank_transactions')
      .select(['txn_date', 'description', 'reference', 'amount_cents', 'status'])
      .where('bank_account_id', '=', bankAccountId)
      .where('txn_date', '>=', month)
      .where(sql<boolean>`txn_date < (${month}::date + interval '1 month')::date`)
      .where('status', 'in', ['unmatched', 'suggested'])
      .orderBy('txn_date')
      .execute();
    const summary: ReportRow[] = [
      { item: 'Statement closing balance', date: null, reference: null, amount: n(rec.statement_balance_cents) },
      { item: 'Ledger movement on the trust bank account (1000) in the month', date: null, reference: null, amount: n(rec.ledger_balance_cents) },
      { item: 'Outstanding deposits (receipts not yet seen on the bank)', date: null, reference: null, amount: n(rec.outstanding_deposits_cents) },
      { item: 'Unpresented payments', date: null, reference: null, amount: n(rec.unpresented_cents) },
      { item: `Status: ${String(rec.status)}${rec.locked_at ? ` (locked ${iso(rec.locked_at)})` : ''}`, date: null, reference: null, amount: null },
    ];
    const lines: ReportRow[] = open.map((t) => ({ item: `${(t.description as string | null) ?? '(no description)'}${t.status === 'suggested' ? ' (match suggested)' : ''}`, date: iso(t.txn_date), reference: (t.reference as string | null) ?? null, amount: n(t.amount_cents) }));
    return {
      ...(await this.base(scheme, 'bank-reconciliation', 'Bank reconciliation', { bankAccountId, account: `${account.bank as string} ${account.bsb as string} ****${account.account_last4 as string}`, period: month.slice(0, 7) }, [col('item', 'Item'), col('date', 'Date', 'date'), col('reference', 'Reference'), col('amount', 'Amount', 'money')])),
      sections: [
        { title: 'Summary', rows: summary, total: null },
        { title: 'Bank lines not yet matched', rows: lines, total: { item: 'Total not matched', date: null, reference: null, amount: sum(lines, 'amount') } },
      ],
      total: null,
      notes: ['Figures are the stored reconciliation for the month; rebuild it on the Banking screen to refresh them.'],
    } satisfies StrataReport;
  }

  // ------------------------------------------------------------------------------------ RPT-ST-09 creditors aged

  async creditorsAged(schemeId: string, q: { asAt?: string }) {
    const scheme = await this.scheme(schemeId);
    const asAt = q.asAt ?? (await this.today());
    const invoices = await this.tx
      .selectFrom('strata.supplier_invoices as i')
      .innerJoin('common.suppliers as s', 's.id', 'i.supplier_id')
      .select(['i.invoice_no', 'i.invoice_date', 'i.due_date', 'i.amount_cents', 'i.status', 's.name as supplier'])
      .where('i.scheme_id', '=', schemeId)
      .where('i.status', 'in', ['approved', 'scheduled'])
      .where('i.invoice_date', '<=', asAt)
      .execute();
    const bySupplier = new Map<string, ReportRow[]>();
    for (const i of invoices) {
      const due = iso(i.due_date) ?? iso(i.invoice_date)!;
      const days = daysBetween(due, asAt);
      const amount = n(i.amount_cents);
      const bucket = days <= 0 ? 'current' : days <= 30 ? 'd1to30' : days <= 60 ? 'd31to60' : days <= 90 ? 'd61to90' : 'd91plus';
      const row: ReportRow = { invoiceNo: i.invoice_no as string, invoiceDate: iso(i.invoice_date), dueDate: due, status: i.status as string, current: 0, d1to30: 0, d31to60: 0, d61to90: 0, d91plus: 0, total: amount };
      row[bucket] = amount;
      bySupplier.set(i.supplier as string, [...(bySupplier.get(i.supplier as string) ?? []), row]);
    }
    const keys = ['current', 'd1to30', 'd31to60', 'd61to90', 'd91plus', 'total'];
    const totalOf = (rows: ReportRow[], label: string): ReportRow => ({ invoiceNo: label, invoiceDate: null, dueDate: null, status: null, ...Object.fromEntries(keys.map((k) => [k, sum(rows, k)])) });
    const sections: ReportSection[] = [...bySupplier.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([supplier, rows]) => ({ title: supplier, rows: rows.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))), total: totalOf(rows, 'Supplier total') }));
    return {
      ...(await this.base(scheme, 'creditors-aged', 'Creditors aged', { asAt }, [
        col('invoiceNo', 'Invoice'),
        col('invoiceDate', 'Invoice date', 'date'),
        col('dueDate', 'Due', 'date'),
        col('status', 'Status'),
        col('current', 'Not yet due', 'money'),
        col('d1to30', '1 to 30 days', 'money'),
        col('d31to60', '31 to 60 days', 'money'),
        col('d61to90', '61 to 90 days', 'money'),
        col('d91plus', '91+ days', 'money'),
        col('total', 'Total', 'money'),
      ])),
      sections,
      total: totalOf(sections.flatMap((s) => s.rows), 'Grand total'),
      notes: ['Approved and scheduled supplier invoices not yet paid, aged from their due date (the invoice date when none). Amounts include GST.'],
    } satisfies StrataReport;
  }

  // --------------------------------------------------------------------------------------- RPT-ST-10 strata roll

  async strataRoll(schemeId: string, q: { asAt?: string }) {
    const scheme = await this.scheme(schemeId);
    const asAt = q.asAt ?? (await this.today());
    const lots = (
      await this.tx
        .selectFrom('strata.lots as l')
        .leftJoin('strata.buildings as b', 'b.id', 'l.building_id')
        .select(['l.id', 'l.lot_number', 'l.unit_label', 'l.entitlement', 'l.lot_type', 'b.name as building'])
        .where('l.scheme_id', '=', schemeId)
        .where('l.deleted_at', 'is', null)
        .where(sql<boolean>`l.created_at::date <= ${asAt}::date`)
        .execute()
    ).sort((a, b) => naturalLot(String(a.lot_number), String(b.lot_number)));
    const owners = lots.length
      ? await this.tx
          .selectFrom('strata.ownerships as o')
          .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
          .select(['o.lot_id', 'o.share_pct', 'o.ownership_type', 'o.is_primary', 'o.valid_from', 'c.first_name', 'c.last_name', 'c.company_name', 'c.email', 'c.postal_address'])
          .where('o.lot_id', 'in', lots.map((l) => l.id as string))
          .where('o.valid_from', '<=', asAt)
          .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
          .orderBy('o.is_primary', 'desc')
          .execute()
      : [];
    const rows: ReportRow[] = lots.map((l) => {
      const os = owners.filter((o) => o.lot_id === l.id);
      return {
        lot: String(l.lot_number),
        unit: (l.unit_label as string | null) ?? null,
        building: (l.building as string | null) ?? null,
        lotType: l.lot_type as string,
        entitlement: Number(l.entitlement),
        owners: os.length ? os.map((o) => `${personName(o as Row)} (${Number(o.share_pct)}%, ${String(o.ownership_type).replace('_', '-')}, since ${iso(o.valid_from)})`).join('; ') : 'No current owner',
        addressForService: os.length ? os.map((o) => formatAddress(o.postal_address) || (o.email as string | null) || 'none recorded').join('; ') : null,
      };
    });
    return {
      ...(await this.base(scheme, 'strata-roll', 'Strata roll', { asAt }, [
        col('lot', 'Lot'),
        col('unit', 'Unit'),
        col('building', 'Building'),
        col('lotType', 'Type'),
        col('entitlement', 'Entitlement', 'number'),
        col('owners', 'Owners (share, type, since)'),
        col('addressForService', 'Address for service'),
      ])),
      sections: [{ title: null, rows, total: null }],
      total: { lot: `${rows.length} lots`, unit: null, building: null, lotType: null, entitlement: sum(rows, 'entitlement'), owners: null, addressForService: null },
      notes: [`Owners on the "as at" date; the address for service is the owner's postal address, or their email when none is recorded.`],
    } satisfies StrataReport;
  }
}
