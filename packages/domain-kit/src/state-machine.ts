/**
 * Declarative state machines (docs/05-architecture/STATE_MACHINES.md): a transition table with guards.
 * An undeclared transition is INVALID_STATE_TRANSITION (409); a guard failure carries the guard's own code (e.g.
 * EVIDENCE_REQUIRED, SUPPLIER_NON_COMPLIANT).
 */

export type GuardResult = { ok: true } | { ok: false; code: string; message: string };
export type Guard<Ctx> = (ctx: Ctx) => GuardResult;

export interface TransitionDef<S extends string, Ctx> {
  from: readonly S[];
  to: S;
  guards?: readonly Guard<Ctx>[];
}

export class StateTransitionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(message);
    this.name = 'StateTransitionError';
  }
}

export interface StateMachine<S extends string, Ctx> {
  readonly states: readonly S[];
  /** Validates `from → to`; returns `to` or throws StateTransitionError. */
  transition(from: S, to: S, ctx: Ctx): S;
  /** States reachable from `from` (ignoring guards). */
  next(from: S): S[];
}

export function defineMachine<S extends string, Ctx>(states: readonly S[], transitions: readonly TransitionDef<S, Ctx>[]): StateMachine<S, Ctx> {
  return {
    states,
    next: (from) => [...new Set(transitions.filter((t) => t.from.includes(from)).map((t) => t.to))],
    transition(from, to, ctx) {
      const candidates = transitions.filter((t) => t.to === to && t.from.includes(from));
      if (candidates.length === 0) throw new StateTransitionError('INVALID_STATE_TRANSITION', `Cannot go from ${from} to ${to}`, from, to);
      let failure: GuardResult | undefined;
      for (const t of candidates) {
        const failed = (t.guards ?? []).map((g) => g(ctx)).find((r) => !r.ok);
        if (!failed) return to;
        failure ??= failed;
      }
      const f = failure as { code: string; message: string };
      throw new StateTransitionError(f.code, f.message, from, to);
    },
  };
}
