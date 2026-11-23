import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditService } from './audit';
import { CLOCK, SystemClock } from './clock';
import { DatabaseModule } from './database';
import { IdempotencyInterceptor } from './idempotency';
import { OutboxService, ProcessedEventsService } from './outbox';
import { OutboxRelay } from './outbox-relay';
import { ProblemFilter } from './problem.filter';
import { RequestContextInterceptor } from './request-context';
import { Scheduler } from './scheduler';

/**
 * API core (VX-003, VX-006): tenant transactions, Problem errors, request context,
 * idempotency, clock, cryptographic audit writer, transactional outbox, and scheduler.
 */
@Global()
@Module({
  imports: [DatabaseModule],
  providers: [
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: CLOCK, useClass: SystemClock },
    AuditService,
    OutboxService,
    ProcessedEventsService,
    OutboxRelay,
    Scheduler,
  ],
  exports: [
    DatabaseModule,
    CLOCK,
    AuditService,
    OutboxService,
    ProcessedEventsService,
    OutboxRelay,
    Scheduler,
  ],
})
export class CoreModule { }
