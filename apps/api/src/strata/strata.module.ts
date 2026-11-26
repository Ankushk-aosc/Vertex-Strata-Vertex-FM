import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../common/approvals/approvals.controller';
import { NotificationsModule } from '../platform/notifications/notifications.controller';
import { ArrearsController } from './arrears/arrears.controller';
import { ArrearsEscalationJob, ArrearsService } from './arrears/arrears.service';
import { InvoicesController } from './invoices/invoices.controller';
import { InvoicesService } from './invoices/invoices.service';
import { LedgerController } from './ledger/ledger.controller';
import { LedgerService } from './ledger/ledger.service';
import { RegisterController } from './register/register.controller';
import { RegisterService } from './register/register.service';
import { StrataReportsController } from './reports/strata-reports.controller';
import { StrataReportsService } from './reports/strata-reports.service';

/** Strata domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports fm/* internals. */
@Module({
  imports: [ApprovalsModule, NotificationsModule],
  controllers: [RegisterController, LedgerController, ArrearsController, InvoicesController, StrataReportsController],
  providers: [RegisterService, LedgerService, ArrearsService, ArrearsEscalationJob, InvoicesService, StrataReportsService],
  exports: [RegisterService, LedgerService, ArrearsService, ArrearsEscalationJob, InvoicesService, StrataReportsService],
})
export class StrataModule {}
