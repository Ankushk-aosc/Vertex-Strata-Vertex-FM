/**
 * KPI tile (docs/08-ux/DASHBOARDS.md, UI_CONSOLIDATION.md): one headline figure with its label and an optional
 * note. Values come from the screen's API response; the tile never computes or invents a figure.
 * The tone colours the accent only: the note text says what the tone means, so colour is never the only signal.
 */
import type { ReactNode } from 'react';

export type KpiTone = 'neutral' | 'good' | 'warning' | 'bad';

const TONE: Record<KpiTone, string> = {
  neutral: 'bg-accent-soft/60 text-navy-600',
  good: 'bg-success-light text-success',
  warning: 'bg-warning-light text-warning',
  bad: 'bg-error-light text-error',
};

export function KPITile({ label, value, note, icon, tone = 'neutral' }: { label: string; value: ReactNode; note?: ReactNode; icon?: ReactNode; tone?: KpiTone }) {
  return (
    <div className="vx-card flex items-start gap-3 p-4" data-tone={tone}>
      {icon && (
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${TONE[tone]}`} aria-hidden="true">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-bold tabular-nums text-heading">{value}</p>
        {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
      </div>
    </div>
  );
}

/** A responsive row of KPI tiles. */
export function KPIRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {children}
    </section>
  );
}
