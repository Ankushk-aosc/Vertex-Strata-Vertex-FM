import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { TenantTransaction } from '../core/database';
import { Errors } from '../core/errors';
import { LedgerService, type JournalInput } from './ledger.service';

const schema = z.object({
  schemeId: z.string().uuid(), fundId: z.string().uuid(), date: z.string().date(),
  type: z.enum(['levy', 'penalty', 'sundry', 'receipt', 'supplier_invoice', 'payment', 'bank_fee']),
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  lotId: z.string().uuid().optional(), supplierId: z.string().uuid().optional(),
  receivableCode: z.enum(['1200', '1210', '2100']).optional(),
  expenseCode: z.string().regex(/^5\d{3}$/).optional(),
  gstCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  sourceId: z.string().uuid().optional(), memo: z.string().max(2000).optional(),
}).strict();
export type StandardPosting = z.infer<typeof schema>;

/** Maps documented entries only. Amounts, GST and receipt allocations are supplied by authorized workflows.
 * Does not calculate rates or choose allocation policy (D-01/D-02/D-03/D-06).
 */
@Injectable()
export class StandardPostings {
  constructor(private readonly transactions: TenantTransaction, private readonly ledger: LedgerService) {}

  async post(input: StandardPosting) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw Errors.validation(parsed.error.issues.map((issue) => ({
      path: `/${issue.path.join('/')}`, code: 'INVALID_POSTING', message: issue.message,
    })));
    const value = parsed.data;
    const invalid = (message: string): never => { throw Errors.validation([{ path: '/', code: 'INVALID_POSTING', message }]); };
    if (['levy', 'penalty', 'sundry', 'receipt'].includes(value.type) && !value.lotId) invalid('A lot is required');
    if (['supplier_invoice', 'payment'].includes(value.type) && !value.supplierId) invalid('A supplier is required');
    if (value.type === 'receipt' && !value.receivableCode) invalid('Explicit receipt allocation account is required');
    if (value.type !== 'receipt' && value.receivableCode) invalid('Receipt allocation applies only to receipts');
    if (value.type !== 'supplier_invoice' && (value.gstCents !== undefined || value.expenseCode)) invalid('GST and expense apply only to invoices');
    if (value.type === 'supplier_invoice' && (!value.expenseCode || (value.gstCents ?? 0) >= value.amountCents)) invalid('An expense and a positive net invoice amount are required');
    if (['supplier_invoice', 'payment', 'bank_fee'].includes(value.type) && value.lotId) invalid('This event cannot carry a lot');
    if (!['supplier_invoice', 'payment'].includes(value.type) && value.supplierId) invalid('This event cannot carry a supplier');
    return this.transactions.run(async (tx) => {
      const accounts = await tx.selectFrom('strata.gl_accounts').select(['id', 'code']).where('scheme_id', '=', value.schemeId).execute();
      const account = (code: string): string => accounts.find((row) => row.code === code)?.id ?? invalid(`Required account ${code} is missing`);
      const lines: JournalInput['lines'] = [];
      const add = (code: string, side: 'debit' | 'credit', amount: number, lotId?: string, supplierId?: string) => {
        if (!amount) return;
        lines.push({ accountId: account(code), fundId: value.fundId, lotId, supplierId,
          debitCents: side === 'debit' ? amount : 0, creditCents: side === 'credit' ? amount : 0 });
      };
      const amount = value.amountCents;
      switch (value.type) {
        case 'levy': case 'penalty': case 'sundry':
          add(value.type === 'sundry' ? '1210' : '1200', 'debit', amount, value.lotId);
          add({ levy: '4000', penalty: '4100', sundry: '4200' }[value.type], 'credit', amount); break;
        case 'receipt': add('1000', 'debit', amount); add(value.receivableCode!, 'credit', amount, value.lotId); break;
        case 'supplier_invoice':
          add(value.expenseCode!, 'debit', amount - (value.gstCents ?? 0));
          add('2200', 'debit', value.gstCents ?? 0);
          add('2000', 'credit', amount, undefined, value.supplierId); break;
        case 'payment': add('2000', 'debit', amount, undefined, value.supplierId); add('1000', 'credit', amount); break;
        case 'bank_fee': add('5900', 'debit', amount); add('1000', 'credit', amount); break;
      }
      return this.ledger.post({ schemeId: value.schemeId, date: value.date, sourceType: value.type,
        sourceId: value.sourceId, memo: value.memo, lines });
    });
  }
}
