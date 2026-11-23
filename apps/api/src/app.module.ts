import { Module } from '@nestjs/common';
import { ConfigModule } from './core/config.module';
import { CoreModule } from './core/core.module';
import { HealthController } from './core/health.controller';
import { SchemesApiModule } from './strata/schemes-api.module';
import { StrataRuntimeModule } from './strata/strata-runtime.module';

/**
 * Root module. Domain modules (platform, common, strata, fm, ai, integrations) are added by their own work items;
 * strata and fm never import each other's internals (docs/15-build/REPOSITORY_STRUCTURE.md).
 */
@Module({
  imports: [ConfigModule, CoreModule, SchemesApiModule.register([StrataRuntimeModule])],
  controllers: [HealthController],
})
export class AppModule {}
