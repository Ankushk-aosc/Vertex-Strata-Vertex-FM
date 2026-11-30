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
import { FinancialReportsService } from './reports/financial-reports.service';
import { StrataReportsService } from './reports/strata-reports.service';
import { CommsController } from './comms/comms.controller';
import { CommsService } from './comms/comms.service';
import { InsuranceController } from './insurance/insurance.controller';
import { InsuranceRemindersJob, InsuranceService } from './insurance/insurance.service';
import { MeetingsController } from './meetings/meetings.controller';
import { MeetingsService } from './meetings/meetings.service';
import { WorksController } from './works/works.controller';
import { WorksService } from './works/works.service';

/** Strata domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports fm/* internals. */
@Module({
  imports: [ApprovalsModule, NotificationsModule],
  controllers: [RegisterController, LedgerController, ArrearsController, InvoicesController, StrataReportsController, WorksController, MeetingsController, CommsController, InsuranceController],
  providers: [RegisterService, LedgerService, ArrearsService, ArrearsEscalationJob, InvoicesService, StrataReportsService, FinancialReportsService, WorksService, MeetingsService, CommsService, InsuranceService, InsuranceRemindersJob],
  exports: [RegisterService, LedgerService, ArrearsService, ArrearsEscalationJob, InvoicesService, StrataReportsService, InsuranceRemindersJob],
})
export class StrataModule {}
