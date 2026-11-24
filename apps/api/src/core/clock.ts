import { Injectable } from '@nestjs/common';

export const CLOCK = Symbol('CLOCK');

export interface Clock {
  now(): Date;
  nowIso(): string;
  nowEpochMs(): number;
}

@Injectable()
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  nowIso(): string {
    return this.now().toISOString();
  }

  nowEpochMs(): number {
    return this.now().getTime();
  }
}

/**
 * Controllable clock for deterministic testing (FAILREC-12, SLA timers, scheduled runs).
 */
export class TestClock implements Clock {
  private current: Date;

  constructor(initial: Date | string | number = new Date('2026-11-23T00:00:00.000Z')) {
    this.current = new Date(initial);
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  nowIso(): string {
    return this.now().toISOString();
  }

  nowEpochMs(): number {
    return this.current.getTime();
  }

  set(time: Date | string | number): void {
    this.current = new Date(time);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  advanceMinutes(minutes: number): void {
    this.advance(minutes * 60 * 1000);
  }

  advanceHours(hours: number): void {
    this.advance(hours * 3600 * 1000);
  }

  advanceDays(days: number): void {
    this.advance(days * 86400 * 1000);
  }
}
