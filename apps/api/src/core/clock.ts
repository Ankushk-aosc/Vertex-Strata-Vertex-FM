/**
 * Injectable time source (docs/15-build/IMPLEMENTATION_GUIDE.md: "Jobs: … use Clock"). Production uses SystemClock;
 * tests use FakeClock and advance it, so schedulers, SLAs and penalties are deterministic.
 */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class FakeClock implements Clock {
  private t: number;

  constructor(start: Date | string | number = '2026-11-24T00:00:00Z') {
    this.t = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.t);
  }

  set(at: Date | string | number): void {
    this.t = new Date(at).getTime();
  }

  advance(ms: number): void {
    this.t += ms;
  }
}
