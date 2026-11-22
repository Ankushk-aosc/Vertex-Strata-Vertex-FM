/**
 * @vertex/ui — Vertex's own design system (not modelled on any vendor UI; risk R-16).
 * VX-001 ships only a placeholder primitive; VX-061 builds the real kit.
 */
import type { ReactNode } from 'react';

export interface PageTitleProps {
  children: ReactNode;
}

export function PageTitle({ children }: PageTitleProps) {
  return <h1 className="vx-page-title">{children}</h1>;
}
