/**
 * @vertex/shared-ui — Vertex's shared design system, used by both product apps (not modelled on any vendor UI; risk R-16). VX-061.
 * Components follow docs/08-ux/COMPONENTS.md, TABLES.md, FORMS.md and UX_STATES.md.
 */
import type { ReactNode } from 'react';

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="vx-page-title text-2xl font-bold tracking-tight text-heading">{children}</h1>;
}

/** Page heading row: title, optional one-line description, and actions or filters on the right. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <PageTitle>{title}</PageTitle>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

/** A titled card section on a page. */
export function Panel({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`vx-card p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold text-heading">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export * from './data-table';
export * from './domain-widgets';
export * from './form';
export * from './kpi';
export * from './money';
export * from './states';
export * from './status';
