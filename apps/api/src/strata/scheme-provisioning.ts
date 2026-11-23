import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantTransaction } from '../core/database';
import { AppError } from '../core/errors';

export interface SchemeProvisioningInput {
  name: string;
  registrationNo: string;
  jurisdiction: string;
  address: Record<string, unknown>;
  levyFrequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual';
  firstDueDate: string;
  fyStartMonth?: number;
  gstRegistered?: boolean;
  /** Supplied by trusted application code after encryption. */
  trustAccount: { bank: string; bsb: string; encryptedAccountNumber: Buffer; last4: string };
}

// Default accounts from docs/03-strata/TRUST_ACCOUNTING.md.
const BANK_CODE = '1000';
const DEFAULT_ACCOUNTS = [
  [BANK_CODE, 'Trust bank – operating', 'asset'],
  ['1010', 'Investments (term deposits)', 'asset'],
  ['1200', 'Levies receivable', 'asset'],
  ['1210', 'Sundry receivable', 'asset'],
  ['2000', 'Creditors', 'liability'],
  ['2100', 'Levies in advance / owner credits', 'liability'],
  ['2200', 'GST payable / receivable (net)', 'liability'],
  ['2900', 'Suspense – unidentified receipts', 'liability'],
  ['3000', "Owners' funds – Admin", 'equity', 'admin'],
  ['3100', "Owners' funds – Capital works", 'equity', 'capital_works'],
  ['4000', 'Levy income', 'income'],
  ['4100', 'Interest/penalty income', 'income'],
  ['4200', 'Other income', 'income'],
  ['5100', 'Insurance', 'expense'],
  ['5200', 'Repairs', 'expense'],
  ['5300', 'Cleaning', 'expense'],
  ['5400', 'Utilities', 'expense'],
  ['5500', 'Management fees', 'expense'],
  ['5600', 'Audit', 'expense'],
  ['5900', 'Bank fees', 'expense'],
] as const;

@Injectable()
export class SchemeProvisioning {
  constructor(private readonly transactions: TenantTransaction) {}

  async create(
    input: SchemeProvisioningInput,
    idFor: (record: string) => string = () => randomUUID(),
  ): Promise<{ id: string }> {
    return this.transactions.run(async (tx) => {
      const tenantId = this.transactions.currentTenantId();
      const schemeId = idFor('scheme');
      const scheme = await tx.insertInto('strata.schemes').values({
        id: schemeId,
        tenant_id: tenantId,
        name: input.name,
        registration_no: input.registrationNo,
        jurisdiction: input.jurisdiction,
        address: input.address,
        levy_frequency: input.levyFrequency,
        first_due_date: input.firstDueDate,
        fy_start_month: input.fyStartMonth,
        gst_registered: input.gstRegistered,
      }).onConflict((conflict) =>
        conflict.columns(['tenant_id', 'jurisdiction', 'registration_no']).doNothing(),
      ).returning('id').executeTakeFirst();

      if (!scheme) {
        throw new AppError(409, 'DUPLICATE_REGISTRATION_NO', {
          detail: 'A scheme with this registration number already exists in this jurisdiction',
        });
      }

      const scope = { tenant_id: tenantId, scheme_id: schemeId };
      const funds = { admin: idFor('admin-fund'), capital_works: idFor('capital-works-fund') };
      await tx.insertInto('strata.funds').values([
        { ...scope, id: funds.admin, type: 'admin', name: 'Admin' },
        { ...scope, id: funds.capital_works, type: 'capital_works', name: 'Capital Works' },
      ]).execute();

      const bankLedgerId = idFor(`gl-${BANK_CODE}`);
      await tx.insertInto('strata.gl_accounts').values(DEFAULT_ACCOUNTS.map(([code, name, type, fund]) => ({
        ...scope,
        id: code === BANK_CODE ? bankLedgerId : idFor(`gl-${code}`),
        code,
        name,
        type,
        fund_id: fund ? funds[fund] : null,
      }))).execute();

      await tx.insertInto('strata.bank_accounts').values({
        ...scope,
        id: idFor('trust-account'),
        bank: input.trustAccount.bank,
        bsb: input.trustAccount.bsb,
        account_no_enc: input.trustAccount.encryptedAccountNumber,
        account_last4: input.trustAccount.last4,
        gl_account_id: bankLedgerId,
      }).execute();

      await tx.insertInto('strata.portal_sites').values({ ...scope, id: idFor('portal') }).execute();
      return { id: schemeId };
    });
  }
}
