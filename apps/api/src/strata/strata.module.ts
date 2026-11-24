import { Module } from '@nestjs/common';
import { LedgerController } from './ledger/ledger.controller';
import { LedgerService } from './ledger/ledger.service';
import { RegisterController } from './register/register.controller';
import { RegisterService } from './register/register.service';

/** Strata domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports fm/* internals. */
@Module({
  controllers: [RegisterController, LedgerController],
  providers: [RegisterService, LedgerService],
  exports: [RegisterService, LedgerService],
})
export class StrataModule {}
