/**
 * Chart of accounts template (docs/03-strata/TRUST_ACCOUNTING.md, "Chart of accounts template").
 * The doc lists the 5xxx expense range by example ("insurance 5100, repairs 5200, …"); exactly those examples are seeded, plus 5900 Bank fees, which the standard postings table uses.
 * `fund` links the owners' funds equity accounts to their fund (3000 Admin, 3100 Capital works).
 */
export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface AccountTemplate {
  code: string;
  name: string;
  type: AccountType;
  fund?: 'admin' | 'capital_works';
}

export const CHART_OF_ACCOUNTS: readonly AccountTemplate[] = [
  { code: '1000', name: 'Trust bank – operating', type: 'asset' },
  { code: '1010', name: 'Investments (term deposits)', type: 'asset' },
  { code: '1200', name: 'Levies receivable', type: 'asset' },
  { code: '1210', name: 'Sundry receivable', type: 'asset' },
  { code: '2000', name: 'Creditors', type: 'liability' },
  { code: '2100', name: 'Levies in advance / owner credits', type: 'liability' },
  { code: '2200', name: 'GST payable / receivable (net)', type: 'liability' },
  { code: '2900', name: 'Suspense – unidentified receipts', type: 'liability' },
  { code: '3000', name: "Owners' funds – Admin", type: 'equity', fund: 'admin' },
  { code: '3100', name: "Owners' funds – Capital works", type: 'equity', fund: 'capital_works' },
  { code: '4000', name: 'Levy income', type: 'income' },
  { code: '4100', name: 'Interest/penalty income', type: 'income' },
  { code: '4200', name: 'Other income', type: 'income' },
  { code: '5100', name: 'Insurance', type: 'expense' },
  { code: '5200', name: 'Repairs', type: 'expense' },
  { code: '5300', name: 'Cleaning', type: 'expense' },
  { code: '5400', name: 'Utilities', type: 'expense' },
  { code: '5500', name: 'Management fees', type: 'expense' },
  { code: '5600', name: 'Audit', type: 'expense' },
  // Named in the 'Standard postings' table (Bank fee → 5900), not in the template list.
  { code: '5900', name: 'Bank fees', type: 'expense' },
];

/** The trust bank account's GL account. */
export const TRUST_BANK_ACCOUNT_CODE = '1000';
