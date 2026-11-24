import { Inject, Injectable, Module } from '@nestjs/common';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { AppError, Errors } from '../core/errors';
import type { Principal } from '../core/request-context';
import { CrnGenerationError, createNumericPocLotCrn } from './lot-crn';
import { LedgerService } from './ledger.service';
import { StandardPostings } from './standard-postings';
import { PeriodClose } from './period-close';
import { type LotCrn, type SchemeCreateRequest, type SchemeTrustAccounts, SCHEME_TRUST_ACCOUNTS, STRATA_LOT_CRN } from './schemes-api.module';
import { STRATA_CHANGES, StrataChangeWriter } from './strata-changes';
import { StrataPermissions } from './strata-permissions';
import { SCHEME_PERMISSIONS } from './strata-route-permissions';

const bankRecord = z.object({
  tenantId: z.string().uuid().transform((value) => value.toLowerCase()),
  jurisdiction: z.string().trim().min(1),
  registrationNo: z.string().trim().min(1),
  bank: z.string().trim().min(1),
  bsb: z.string().regex(/^\d{3}-\d{3}$/),
  last4: z.string().regex(/^\d{4}$/),
  encryptedAccountNumber: z.string().min(4).refine((value) =>
    Buffer.from(value, 'base64').length >= 29 && Buffer.from(value, 'base64').toString('base64') === value,
  ),
}).strict();

@Injectable()
class ConfiguredTrustAccounts implements SchemeTrustAccounts {
  private readonly records: z.infer<typeof bankRecord>[];

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    try {
      this.records = z.array(bankRecord).parse(JSON.parse(config.STRATA_TRUST_ACCOUNTS_JSON ?? '[]'));
      const keys = this.records.map(({ tenantId, jurisdiction, registrationNo }) => JSON.stringify([tenantId, jurisdiction, registrationNo]));
      if (new Set(keys).size !== keys.length) throw new Error('duplicate scheme');
    } catch {
      throw new Error('STRATA_TRUST_ACCOUNTS_JSON must contain unique scheme records with base64 ciphertext');
    }
  }

  async resolve(principal: Principal, scheme: SchemeCreateRequest) {
    const account = this.records.find((record) => record.tenantId === principal.tenantId &&
      record.jurisdiction === scheme.jurisdiction && record.registrationNo === scheme.registrationNo);
    if (!account) throw new AppError(503, 'TRUST_ACCOUNT_UNAVAILABLE', { detail: 'Trust account details have not been configured for this scheme' });
    return {
      bank: account.bank, bsb: account.bsb, last4: account.last4,
      encryptedAccountNumber: Buffer.from(account.encryptedAccountNumber, 'base64'),
    };
  }
}

@Injectable()
export class ConfiguredLotCrn implements LotCrn {
  private readonly generator = createNumericPocLotCrn();
  readonly profileId = this.generator.profileId;
  readonly uniquenessScope = this.generator.uniquenessScope;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  generate(input: Parameters<LotCrn['generate']>[0]): string {
    if (this.config.NODE_ENV === 'production' || this.config.STRATA_CRN_PROFILE !== 'numeric-luhn-poc') {
      throw new AppError(503, 'CRN_UNAVAILABLE', { detail: 'An approved payment reference generator has not been configured' });
    }
    try {
      return this.generator.generate(input);
    } catch (error) {
      if (!(error instanceof CrnGenerationError)) throw error;
      throw Errors.validation([
        { path: '/lotNumber', code: error.code, message: error.message },
      ]);
    }
  }
}

@Module({
  providers: [
    LedgerService,
    StandardPostings,
    PeriodClose,
    { provide: SCHEME_PERMISSIONS, useClass: StrataPermissions },
    { provide: SCHEME_TRUST_ACCOUNTS, useClass: ConfiguredTrustAccounts },
    { provide: STRATA_LOT_CRN, useClass: ConfiguredLotCrn },
    { provide: STRATA_CHANGES, useClass: StrataChangeWriter },
  ],
  exports: [SCHEME_PERMISSIONS, SCHEME_TRUST_ACCOUNTS, STRATA_LOT_CRN, STRATA_CHANGES, LedgerService, StandardPostings, PeriodClose],
})
export class StrataRuntimeModule {}
