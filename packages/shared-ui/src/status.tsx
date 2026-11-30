/**
 * StatusBadge (COMPONENTS.md: colour by state family — draft gray, active blue, warning amber, done green, error red),
 * EntityHeader (title, status badge, key facts, primary actions) and SLAClock (countdown; amber at 80 %, red at 100 %).
 */
import type { ReactNode } from 'react';

export type StatusFamily = 'draft' | 'active' | 'warning' | 'done' | 'error';

const FAMILY_CLASS: Record<StatusFamily, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  active: 'bg-info-light text-[#0B5670] border-info-border',
  warning: 'bg-warning-light text-[#7A4807] border-warning-border',
  done: 'bg-success-light text-[#005C42] border-success-border',
  error: 'bg-error-light text-[#8A2820] border-error-border',
};

/** Default family for statuses used across the state machines (STATE_MACHINES.md); unknown statuses are "draft". */
const STATUS_FAMILY: Record<string, StatusFamily> = {
  draft: 'draft', pending: 'draft', pending_review: 'draft', new: 'draft', proposed: 'draft', open: 'active',
  active: 'active', assigned: 'active', accepted: 'active', in_progress: 'active', issued: 'active', submitted: 'active', live: 'active',
  on_hold: 'warning', expiring: 'warning', at_risk: 'warning', awaiting_approval: 'warning', part_paid: 'warning', overdue: 'warning',
  completed: 'done', verified: 'done', closed: 'done', paid: 'done', compliant: 'done', clean: 'done', approved: 'done', locked: 'done', published: 'done',
  cancelled: 'error', rejected: 'error', failed: 'error', breached: 'error', non_compliant: 'error', infected: 'error', declined: 'error', expired: 'error',
};

export const statusFamily = (status: string): StatusFamily => STATUS_FAMILY[status] ?? 'draft';
const label = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function StatusBadge({ status, family, children }: { status: string; family?: StatusFamily; children?: ReactNode }) {
  const f = family ?? statusFamily(status);
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${FAMILY_CLASS[f]}`} data-family={f}>
      {children ?? label(status)}
    </span>
  );
}

export interface KeyFact {
  label: string;
  value: ReactNode;
}

export function EntityHeader({ title, status, facts = [], actions }: { title: string; status?: string; facts?: KeyFact[]; actions?: ReactNode }) {
  return (
    <header className="vx-card mb-4 flex flex-wrap items-start justify-between gap-4 p-5">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-heading">{title}</h1>
          {status && <StatusBadge status={status} />}
        </div>
        {facts.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {facts.map((f) => (
              <div key={f.label} className="flex gap-1">
                <dt className="text-muted">{f.label}:</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </header>
  );
}

export type SlaState = 'on_track' | 'at_risk' | 'breached';

/** BR-FM-03: at risk at 80 % elapsed, breached at 100 %. `now` is injectable for tests. */
export function slaClockState(startedAt: Date, dueAt: Date, now: Date): { state: SlaState; remainingMs: number; elapsedPct: number } {
  const total = dueAt.getTime() - startedAt.getTime();
  const elapsed = now.getTime() - startedAt.getTime();
  const pct = total > 0 ? elapsed / total : 1;
  return { state: pct >= 1 ? 'breached' : pct >= 0.8 ? 'at_risk' : 'on_track', remainingMs: dueAt.getTime() - now.getTime(), elapsedPct: Math.max(0, Math.min(1, pct)) };
}

function duration(ms: number) {
  const m = Math.round(Math.abs(ms) / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
}

export function SLAClock({ startedAt, dueAt, now = new Date(), label: what = 'Response' }: { startedAt: Date; dueAt: Date; now?: Date; label?: string }) {
  const c = slaClockState(startedAt, dueAt, now);
  const fam: StatusFamily = c.state === 'breached' ? 'error' : c.state === 'at_risk' ? 'warning' : 'active';
  const text = c.state === 'breached' ? `${what} overdue by ${duration(c.remainingMs)}` : `${what} due in ${duration(c.remainingMs)}`;
  return (
    <StatusBadge status={c.state} family={fam}>
      <time dateTime={dueAt.toISOString()} title={dueAt.toISOString()}>
        {text}
      </time>
    </StatusBadge>
  );
}
