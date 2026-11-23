import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './core/config.module';
import { CoreModule } from './core/core.module';
import { HealthController } from './core/health.controller';
import { EventsModule } from './events/events.module';

/**
 * Root module. Domain modules (platform, common, strata, fm, ai, integrations) are added by their own work items;
 * strata and fm never import each other's internals (docs/15-build/REPOSITORY_STRUCTURE.md).
 */
@Module({
  imports: [ConfigModule, CoreModule, EventsModule, AuthModule],
  controllers: [HealthController],
})
export class AppModule {}
