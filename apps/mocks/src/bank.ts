/**
 * mock-bank statement generator (docs/10-integrations/MOCK_INTEGRATIONS.md: "Generate statement from Vertex pay-ins
 * + noise (bank fees, unknown deposits, wrong refs)"; SEED_DATA.md: "25 lines (20 matchable, 3 suggested, 2 unknown
 * incl. bank fee)"). Matching order in Vertex (TRUST_ACCOUNTING.md): provider txn id → CRN + amount → amount + date.
 *   matchable: correct CRN and amount · suggested: right amount and date, reference garbled or missing
 *   unknown: a bank fee and a deposit with no matching charge.
 * All references and amounts are synthetic.
 */
export interface PayIn {
  crn: string;
  amountCents: number;
  date: string;
  payer?: string;
}

export interface StatementLine {
  date: string;
  description: string;
  reference: string;
  amountCents: number;
  kind: 'matchable' | 'suggested' | 'unknown';
  bankTxnId: string;
}

/** Luhn check digit — the bank validates CRNs like a BPAY-style biller would (independent of Vertex code). */
export function luhnDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

/** CRNs for a scheme number and lots 1..n (same rule as LEVY_ENGINE.md: scheme digits + 4-digit lot + Luhn). */
export function crnsFor(schemeNumber: string, lots: number): string[] {
  const s = schemeNumber.replace(/\D/g, '');
  return Array.from({ length: lots }, (_, i) => {
    const body = s + String(i + 1).padStart(4, '0');
    return body + luhnDigit(body);
  });
}

/** Deterministic pseudo-random stream (so CI statements are stable). */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 0x1_0000_0000;
  };
}

export function seedPayIns(crns: string[], month: string, count = 23, seed = 42): PayIn[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => ({
    crn: crns[i % crns.length]!,
    amountCents: 50_000 + Math.floor(r() * 200_000),
    date: `${month}-${String(1 + Math.floor(r() * 27)).padStart(2, '0')}`,
    payer: `Payer ${i + 1}`,
  }));
}

export function generateStatement(payIns: PayIn[], opts: { matchable?: number; suggested?: number; month: string; seed?: number }): StatementLine[] {
  const matchable = opts.matchable ?? 20;
  const suggested = opts.suggested ?? 3;
  if (payIns.length < matchable + suggested) throw new RangeError(`need at least ${matchable + suggested} pay-ins`);
  const r = rng(opts.seed ?? 7);
  const lines: StatementLine[] = [];
  let n = 0;
  const id = () => `BTX-${opts.month.replace('-', '')}-${String(++n).padStart(4, '0')}`;
  for (const p of payIns.slice(0, matchable)) lines.push({ date: p.date, description: `BPAY ${p.payer ?? ''}`.trim(), reference: p.crn, amountCents: p.amountCents, kind: 'matchable', bankTxnId: id() });
  for (const [i, p] of payIns.slice(matchable, matchable + suggested).entries()) {
    // wrong reference: a transposed digit (fails Luhn) or no reference at all
    const ref = i === 2 ? '' : p.crn.slice(0, -3) + p.crn.at(-2) + p.crn.at(-3) + p.crn.at(-1);
    lines.push({ date: p.date, description: `DIRECT CREDIT ${p.payer ?? ''}`.trim(), reference: ref, amountCents: p.amountCents, kind: 'suggested', bankTxnId: id() });
  }
  lines.push({ date: `${opts.month}-28`, description: 'ACCOUNT FEE', reference: '', amountCents: -1_250, kind: 'unknown', bankTxnId: id() });
  lines.push({ date: `${opts.month}-${String(10 + Math.floor(r() * 10)).padStart(2, '0')}`, description: 'DEPOSIT UNKNOWN PAYER', reference: 'REF 000000', amountCents: 33_333, kind: 'unknown', bankTxnId: id() });
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.bankTxnId.localeCompare(b.bankTxnId));
}

const money = (c: number) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;

/** CSV as most AU business banking exports: date, description, reference, amount, balance; header row. */
export function toCsv(lines: StatementLine[], openingCents: number): string {
  let bal = openingCents;
  const rows = lines.map((l) => {
    bal += l.amountCents;
    return [l.date, l.description, l.reference, money(l.amountCents), money(bal), l.bankTxnId].map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',');
  });
  return ['Date,Description,Reference,Amount,Balance,Transaction Id', ...rows].join('\n') + '\n';
}

/** Minimal ISO 20022 camt.053 (BkToCstmrStmt) for the same lines. */
export function toCamt053(lines: StatementLine[], account: string, openingCents: number): string {
  const closing = lines.reduce((s, l) => s + l.amountCents, openingCents);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const ntry = lines
    .map(
      (l) => `<Ntry><Amt Ccy="AUD">${money(Math.abs(l.amountCents))}</Amt><CdtDbtInd>${l.amountCents >= 0 ? 'CRDT' : 'DBIT'}</CdtDbtInd><BookgDt><Dt>${l.date}</Dt></BookgDt><AcctSvcrRef>${l.bankTxnId}</AcctSvcrRef><NtryDtls><TxDtls><RmtInf><Ustrd>${esc(l.reference || l.description)}</Ustrd></RmtInf></TxDtls></NtryDtls><AddtlNtryInf>${esc(l.description)}</AddtlNtryInf></Ntry>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><Othr><Id>${esc(account)}</Id></Othr></Id></Acct><Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="AUD">${money(openingCents)}</Amt></Bal><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="AUD">${money(closing)}</Amt></Bal>${ntry}</Stmt></BkToCstmrStmt></Document>`;
}
