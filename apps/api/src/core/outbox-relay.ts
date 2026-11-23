import { Inject, Injectable, Optional } from '@nestjs/common';
import { sql } from 'kysely';
import { CLOCK, type Clock, SystemClock } from './clock';
import { DB } from './database';
import type { OutboxEventRecord } from './outbox';
import type { Db } from './request-context';

export type EventHandler = (event: OutboxEventRecord) => Promise<void>;

@Injectable()
export class OutboxRelay {
  private readonly handlers = new Map<string, EventHandler[]>();
  private readonly wildcardHandlers: EventHandler[] = [];
  private readonly clock: Clock;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Optional() @Inject(CLOCK) clock?: Clock,
  ) {
    this.clock = clock ?? new SystemClock();
  }

  /**
   * Registers an event handler for a specific event type, or '*' for all event types.
   */
  subscribe(type: string, handler: EventHandler): () => void {
    if (type === '*') {
      this.wildcardHandlers.push(handler);
      return () => {
        const idx = this.wildcardHandlers.indexOf(handler);
        if (idx >= 0) this.wildcardHandlers.splice(idx, 1);
      };
    }

    const current = this.handlers.get(type) ?? [];
    current.push(handler);
    this.handlers.set(type, current);

    return () => {
      const list = this.handlers.get(type);
      if (list) {
        const idx = list.indexOf(handler);
        if (idx >= 0) list.splice(idx, 1);
      }
    };
  }

  /**
   * Fetches and dispatches unpublished outbox events (FAILREC-04).
   * After each successful dispatch, marks `published_at = now()`.
   */
  async relayBatch(options: { limit?: number; tenantId?: string } = {}): Promise<number> {
    const limit = options.limit ?? 50;

    const unpublished = options.tenantId
      ? await sql<OutboxEventRecord>`
          SELECT id, tenant_id, type, version, subject_type, subject_id, payload, trace_id, created_at, published_at
          FROM platform.outbox_events
          WHERE published_at IS NULL AND tenant_id = ${options.tenantId}::uuid
          ORDER BY created_at ASC
          LIMIT ${limit}
        `.execute(this.db)
      : await sql<OutboxEventRecord>`
          SELECT id, tenant_id, type, version, subject_type, subject_id, payload, trace_id, created_at, published_at
          FROM platform.outbox_events
          WHERE published_at IS NULL
          ORDER BY created_at ASC
          LIMIT ${limit}
        `.execute(this.db);

    let processedCount = 0;

    for (const event of unpublished.rows) {
      const specific = this.handlers.get(event.type) ?? [];
      const listeners = [...specific, ...this.wildcardHandlers];

      for (const listener of listeners) {
        await listener(event);
      }

      const publishedAt = this.clock.nowIso();
      await sql`
        UPDATE platform.outbox_events
        SET published_at = ${publishedAt}::timestamptz
        WHERE id = ${event.id}::uuid
      `.execute(this.db);

      processedCount++;
    }

    return processedCount;
  }
}
