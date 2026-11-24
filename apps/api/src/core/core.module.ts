import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { DatabaseModule } from './database';
import { FieldCrypto } from './field-crypto';
import { IdempotencyInterceptor } from './idempotency';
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
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    FieldCrypto,
  ],
  exports: [DatabaseModule, FieldCrypto],
})
export class CoreModule {}
