import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ZodPipe } from '../core/validation';
import { LedgerQueries, ledgerRange, type LedgerRange } from './ledger-queries';
import { TenantTransaction } from '../core/database';
import { currentContext } from '../core/request-context';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';
import { Inject } from '@nestjs/common';
import { RequireStrataPermission, strataIdSchema, StrataPermissionGuard } from './strata-route-permissions';

@Controller('strata/lots')
@UseGuards(StrataPermissionGuard)
export class LotLedgerController {
  constructor(private readonly queries: LedgerQueries, private readonly transactions: TenantTransaction,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges) {}

  @Get(':lotId/ledger')
  @RequireStrataPermission('strata.ledger.read')
  async ledger(@Param('lotId', new ZodPipe(strataIdSchema)) lotId: string,
    @Query(new ZodPipe(ledgerRange)) range: LedgerRange) {
    const result = await this.queries.lotLedger(lotId, range);
    if (currentContext()?.principal?.actorType === 'user') {
      await this.transactions.run(() => this.changes.record('strata.lot_ledger.read', 'lot', lotId, { lotId }));
    }
    return result;
  }
}
