import { sql } from 'kysely';
import type { TenantTransaction } from '../core/database';
import type { Tx } from '../core/request-context';
import type { EventEnvelope } from './relay';

/**
 * Base for idempotent event consumers (docs/05-architecture/EVENTS.md: "Consumers must be idempotent on id").
 * The (consumer, event id) marker in platform.processed_events and the consumer's own writes share one tenant
 * transaction: the effect happens exactly once even if the event is delivered twice, and a failed handler leaves no mark,
 * so a retry can succeed.
 */
export abstract class IdempotentConsumer {
  protected constructor(
    readonly name: string,
    protected readonly tenantTx: TenantTransaction,
  ) {}

  /** Event types this consumer handles. */
  abstract readonly types: readonly string[];

  protected abstract handle(tx: Tx, event: EventEnvelope): Promise<void>;

  /** Returns true if the event was processed now, false if it was a duplicate. */
  async process(event: EventEnvelope): Promise<boolean> {
    if (!this.types.includes(event.type)) return false;
    return this.tenantTx.run(
      async (tx) => {
        const claimed = await sql`
          INSERT INTO platform.processed_events (consumer, event_id) VALUES (${this.name}, ${event.id})
          ON CONFLICT DO NOTHING RETURNING 1`.execute(tx);
        if (claimed.rows.length === 0) return false;
        await this.handle(tx, event);
        return true;
      },
      { tenantId: event.tenant_id },
    );
  }
}
