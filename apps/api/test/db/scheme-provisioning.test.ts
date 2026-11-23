import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { SchemeProvisioning, type SchemeProvisioningInput } from '../../src/strata/scheme-provisioning';
import { APP_DATABASE_URL } from './helpers';

const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
const schemes = new SchemeProvisioning(transactions);
const input: SchemeProvisioningInput = {
  name: 'Harbour View',
  registrationNo: 'CTS-12345',
  jurisdiction: 'AU-QLD',
  address: { suburb: 'Brisbane' },
  levyFrequency: 'quarterly',
  firstDueDate: '2027-01-01',
  trustAccount: {
    bank: 'Synthetic bank',
    bsb: '000-000',
    encryptedAccountNumber: Buffer.from('synthetic ciphertext fixture'),
    last4: '1234',
  },
};

afterAll(() => db.destroy());

describe('VX-021 scheme provisioning', () => {
  it('creates the scheme and its required records, then rejects the same registration', async () => {
    const tenantId = randomUUID();
    const rolledBack = new Error('Rollback successful fixture');
    await expect(requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        const { id } = await schemes.create(input);
        expect(await tx.selectFrom('strata.schemes').select('registration_no').where('id', '=', id).executeTakeFirst())
          .toEqual({ registration_no: input.registrationNo });
        const funds = await tx.selectFrom('strata.funds').select('type').where('scheme_id', '=', id).orderBy('type').execute();
        expect(funds).toEqual([{ type: 'admin' }, { type: 'capital_works' }]);
        const accounts = await tx.selectFrom('strata.gl_accounts').select(['id', 'code']).where('scheme_id', '=', id).execute();
        expect(accounts).toHaveLength(20);
        const banks = await tx.selectFrom('strata.bank_accounts').select(['gl_account_id', 'account_no_enc', 'account_last4'])
          .where('scheme_id', '=', id).execute();
        expect(banks).toEqual([{
          gl_account_id: accounts.find((account) => account.code === '1000')?.id,
          account_no_enc: input.trustAccount.encryptedAccountNumber,
          account_last4: '1234',
        }]);
        expect(await tx.selectFrom('strata.portal_sites').select('id').where('scheme_id', '=', id).execute())
          .toHaveLength(1);
        await expect(schemes.create(input)).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_REGISTRATION_NO' });
        throw rolledBack;
      }),
    )).rejects.toBe(rolledBack);
  });

  it('rolls back earlier inserts when the trust account insert fails', async () => {
    const tenantId = randomUUID();
    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, async () => {
      await expect(schemes.create({
        ...input,
        trustAccount: { ...input.trustAccount, last4: '12345' },
      })).rejects.toMatchObject({ code: '22001' });
      await transactions.run(async (tx) => {
        expect(await tx.selectFrom('strata.schemes').select('id').execute()).toEqual([]);
        expect(await tx.selectFrom('strata.funds').select('id').execute()).toEqual([]);
        expect(await tx.selectFrom('strata.gl_accounts').select('id').execute()).toEqual([]);
        expect(await tx.selectFrom('strata.bank_accounts').select('id').execute()).toEqual([]);
        expect(await tx.selectFrom('strata.portal_sites').select('id').execute()).toEqual([]);
      });
    });
  });
});
