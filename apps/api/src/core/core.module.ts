import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { DatabaseModule } from './database';
import { EncryptionService } from './encryption';
import { IdempotencyInterceptor } from './idempotency';
import { InvariantsService } from './invariants.service';
import { RetentionService } from './retention.service';
import { ProblemFilter } from './problem.filter';
import { RequestContextInterceptor } from './request-context';

/**
 * API core (VX-003): tenant transactions, Problem errors, request context and idempotency.
 * Interceptor order matters: the request context must exist before idempotency opens the tenant transaction.
 */
@Global()
@Module({
  imports: [DatabaseModule],
  providers: [
    EncryptionService,
    InvariantsService,
    RetentionService,
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
  exports: [DatabaseModule, EncryptionService, InvariantsService, RetentionService],
})
export class CoreModule {}
