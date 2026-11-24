import { describe, expect, it } from 'vitest';
import { computeAuditHash } from './audit';
import { TestClock } from './clock';
import { canonicalJson } from './idempotency';
import { scrub } from './logging';
import { Scheduler } from './scheduler';

describe('Clock abstraction (VX-006 / FAILREC-12)', () => {
  it('controls time deterministically with advance and set', () => {
    const clock = new TestClock('2026-11-23T00:00:00.000Z');
    expect(clock.nowIso()).toBe('2026-11-23T00:00:00.000Z');
    expect(clock.nowEpochMs()).toBe(1795392000000);

    clock.advance(5000);
    expect(clock.nowIso()).toBe('2026-11-23T00:00:05.000Z');

    clock.advanceMinutes(30);
    expect(clock.nowIso()).toBe('2026-11-23T00:30:05.000Z');

    clock.advanceHours(2);
    expect(clock.nowIso()).toBe('2026-11-23T02:30:05.000Z');

    clock.set('2027-01-01T00:00:00.000Z');
    expect(clock.nowIso()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('Cryptographic audit writer hashing & scrubbing (FT-SH-07 / SEC-14)', () => {
  it('scrubs sensitive credentials, tokens, and bank details recursively', () => {
    const raw = {
      username: 'coordinator1',
      password: 'super-secret-password',
      token: 'jwt-bearer-xyz',
      supplier: {
        name: 'Plumbing Works Pty Ltd',
        bank_account_enc: 'enc-blob',
        bsb: '123-456',
        account_number: '987654321',
        rate: 150,
      },
    };

    const scrubbed = scrub(raw) as Record<string, unknown>;
    expect(scrubbed.username).toBe('coordinator1');
    expect(scrubbed.password).toBe('[REDACTED]');
    expect(scrubbed.token).toBe('[REDACTED]');

    const scrubbedSupplier = scrubbed.supplier as Record<string, unknown>;
    expect(scrubbedSupplier.name).toBe('Plumbing Works Pty Ltd');
    expect(scrubbedSupplier.bank_account_enc).toBe('[REDACTED]');
    expect(scrubbedSupplier.bsb).toBe('[REDACTED]');
    expect(scrubbedSupplier.account_number).toBe('[REDACTED]');
    expect(scrubbedSupplier.rate).toBe(150);
  });

  it('computes deterministic SHA-256 hash regardless of object key order', () => {
    const prevHash = 'a'.repeat(64);
    const event1 = {
      tenant_id: 'tenant-1',
      action: 'work_order.status_changed',
      occurred_at: '2026-11-23T09:00:00.000Z',
      before: { status: 'draft', priority: 'normal' },
      after: { status: 'submitted', priority: 'normal' },
    };

    const event2 = {
      after: { priority: 'normal', status: 'submitted' },
      action: 'work_order.status_changed',
      tenant_id: 'tenant-1',
      before: { priority: 'normal', status: 'draft' },
      occurred_at: '2026-11-23T09:00:00.000Z',
    };

    const hash1 = computeAuditHash(prevHash, event1);
    const hash2 = computeAuditHash(prevHash, event2);

    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it('hash changes if previous hash changes (chain dependency)', () => {
    const event = {
      tenant_id: 'tenant-1',
      action: 'work_order.created',
      occurred_at: '2026-11-23T09:00:00.000Z',
    };

    const hash1 = computeAuditHash('0'.repeat(64), event);
    const hash2 = computeAuditHash('1'.repeat(64), event);

    expect(hash1).not.toBe(hash2);
  });
});

describe('Scheduler repeatable job execution (FAILREC-12)', () => {
  it('triggers due jobs when Clock advances past interval', async () => {
    const clock = new TestClock('2026-11-23T00:00:00.000Z');
    const scheduler = new Scheduler(clock);

    let slaRunCount = 0;
    scheduler.registerJob({
      key: 'sla-monitor',
      intervalMs: 5 * 60 * 1000, // 5 min
      handler: async () => {
        slaRunCount++;
      },
    });

    // Initial tick runs the job
    const run1 = await scheduler.tick();
    expect(run1).toEqual(['sla-monitor']);
    expect(slaRunCount).toBe(1);

    // Advancing only 2 minutes does not trigger again
    clock.advanceMinutes(2);
    const run2 = await scheduler.tick();
    expect(run2).toEqual([]);
    expect(slaRunCount).toBe(1);

    // Advancing 3 more minutes (5 minutes total) triggers the job
    clock.advanceMinutes(3);
    const run3 = await scheduler.tick();
    expect(run3).toEqual(['sla-monitor']);
    expect(slaRunCount).toBe(2);
  });
});
