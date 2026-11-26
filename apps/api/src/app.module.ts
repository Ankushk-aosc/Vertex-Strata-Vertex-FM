import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.controller';
import { AuthModule } from './auth/auth.module';
import { ApprovalsModule } from './common/approvals/approvals.controller';
import { SuppliersModule } from './common/suppliers/suppliers.controller';
import { ConfigModule } from './core/config.module';
import { CoreModule } from './core/core.module';
import { HealthController } from './core/health.controller';
import { EventsModule } from './events/events.module';
import { FmModule } from './fm/fm.module';
import { WebhooksModule } from './integrations/webhooks.controller';
import { ContactsModule } from './platform/contacts/contacts.controller';
import { DocumentsModule } from './platform/documents/documents.controller';
import { NotificationsModule } from './platform/notifications/notifications.controller';
import { SearchModule } from './platform/search/search.controller';
import { TenantsModule } from './platform/tenants/tenants.controller';
import { FinanceModule } from './strata/finance/finance.controller';
import { StrataModule } from './strata/strata.module';

/**
 * Root module. Domain modules (platform, common, strata, fm, ai, integrations) are added by their own work items;
 * strata and fm never import each other's internals (docs/15-build/REPOSITORY_STRUCTURE.md).
 */
@Module({
  imports: [ConfigModule, CoreModule, EventsModule, AuthModule, TenantsModule, ContactsModule, DocumentsModule, NotificationsModule, SearchModule, SuppliersModule, ApprovalsModule, StrataModule, FinanceModule, FmModule, AiModule, WebhooksModule],
  controllers: [HealthController],
})
export class AppModule {}
