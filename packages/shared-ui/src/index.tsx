/**
 * @vertex/shared-ui — Vertex's shared design system, used by both product apps (not modelled on any vendor UI; risk R-16). VX-061.
 * Components follow docs/08-ux/COMPONENTS.md, TABLES.md, FORMS.md and UX_STATES.md.
 */
import type { ReactNode } from 'react';

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="vx-page-title text-2xl font-semibold">{children}</h1>;
}

export * from './data-table';
export * from './domain-widgets';
export * from './form';
export * from './invoice-uploader';
export * from './money';
export * from './states';
export * from './status';
export * from './ai-eval-dashboard';
