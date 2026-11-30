/**
 * AppShell (docs/08-ux/COMPONENTS.md, NAVIGATION.md, UI_CONSOLIDATION.md): navy sidebar with the product's
 * permission-filtered sections, a top bar with breadcrumbs, tenant switcher, a link to the other Vertex product when
 * the tenant licenses it, live unread notifications and sign out. Below the lg breakpoint the sidebar becomes an
 * off-canvas menu. Shared by both product apps; the visual design comes from the separately built UI prototypes.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { Me } from '@vertex/contracts';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { Bell, Building2, ChevronDown, ChevronRight, ExternalLink, LogOut, Menu, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { PRODUCT_NAMES, type Product } from './config';
import { navIcon } from './icons';
import { type MenuSection, visibleMenu } from './menu';

export interface ProductLink {
  product: Product;
  name: string;
  url: string;
}

export interface AppShellProps {
  product: Product;
  me: Me;
  sections: MenuSection[];
  /** The other product's app, shown only when the active tenant licenses it. */
  otherProduct?: ProductLink;
  /** Unread in-app notifications (VX-009); undefined while loading. */
  unreadCount?: number;
  onSwitchTenant: (tenantId: string) => Promise<void>;
  onLogout: () => void;
}

const PRODUCT_TAGLINE: Record<Product, string> = { strata: 'Strata management', fm: 'Facilities management' };

const initials = (name?: string) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

/** The menu item (and its section) that owns the current path, for breadcrumbs. */
function currentItem(sections: MenuSection[], pathname: string) {
  let best: { section: MenuSection; label: string; to: string } | undefined;
  for (const s of sections)
    for (const i of s.items)
      if ((pathname === i.to || pathname.startsWith(`${i.to}/`)) && (!best || i.to.length > best.to.length)) best = { section: s, label: i.label, to: i.to };
  return best;
}

function VertexMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#0D4775" />
      <path d="M8 9l8 15 8-15" fill="none" stroke="#27C6B8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AppShell({ product, me, sections, otherProduct, unreadCount, onSwitchTenant, onLogout }: AppShellProps) {
  const visible = visibleMenu(me, sections);
  const [switching, setSwitching] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const otherTenants = (me.tenants ?? []).filter((t) => t.id !== me.tenant?.id);
  const crumb = currentItem(visible, pathname);

  // Close the mobile menu on navigation and on Escape.
  useEffect(() => setNavOpen(false), [pathname]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  return (
    <div className="flex min-h-screen bg-surface-bg font-sans text-body" data-product={product}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {navOpen && <div className="fixed inset-0 z-30 bg-navy/60 backdrop-blur-sm lg:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />}

      <aside
        id="main-navigation"
        aria-label="Main navigation"
        className={`${navOpen ? 'fixed inset-y-0 left-0 z-40 flex shadow-soft-lg' : 'hidden'} w-64 shrink-0 flex-col bg-navy text-white lg:sticky lg:top-0 lg:flex lg:h-screen`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link to="/app" aria-label={PRODUCT_NAMES[product]} className="flex items-center gap-2.5 rounded-lg">
            <VertexMark />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-extrabold tracking-[0.14em]">VERTEX</span>
              <span className="text-xs font-medium text-teal-bright">{PRODUCT_TAGLINE[product]}</span>
            </span>
          </Link>
          <button type="button" className="rounded-md p-1.5 text-white/75 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <nav className="vx-sidebar-scroll flex-1 overflow-y-auto px-3 py-3">
          {visible.map((s) => (
            <section key={s.id} aria-labelledby={`nav-${s.id}`} className="mb-4">
              <h2 id={`nav-${s.id}`} className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/60">
                {s.label}
              </h2>
              <ul className="space-y-0.5">
                {s.items.map((i) => {
                  const Icon = navIcon(i.icon);
                  return (
                    <li key={i.to}>
                      <Link
                        to={i.to}
                        className="group flex items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-sm font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                        activeProps={{ className: '!border-teal/70 bg-teal/20 !text-white font-semibold', 'aria-current': 'page' }}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-white/70 group-hover:text-white" aria-hidden="true" />
                        <span className="truncate">{i.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
        <div className="shrink-0 border-t border-white/10 px-4 py-3 text-xs text-white/60">{me.tenant?.name}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 px-3 pt-3 sm:px-5" role="banner">
          <div className="flex h-14 items-center gap-2 rounded-xl border border-surface-line bg-white/95 px-3 shadow-soft backdrop-blur sm:gap-3 sm:px-4">
            <button
              type="button"
              className="rounded-md p-1.5 text-body hover:bg-surface-bg lg:hidden"
              onClick={() => setNavOpen(true)}
              aria-label="Open menu"
              aria-expanded={navOpen}
              aria-controls="main-navigation"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
              <ol className="flex items-center gap-1.5 text-sm">
                <li className="text-muted">{PRODUCT_NAMES[product]}</li>
                {crumb && (
                  <>
                    <li aria-hidden="true">
                      <ChevronRight className="h-3.5 w-3.5 text-muted" />
                    </li>
                    <li className="text-muted">{crumb.section.label}</li>
                    <li aria-hidden="true">
                      <ChevronRight className="h-3.5 w-3.5 text-muted" />
                    </li>
                    <li className="truncate font-semibold text-heading" aria-current="page">
                      {crumb.label}
                    </li>
                  </>
                )}
              </ol>
            </nav>

            <div className="flex-1" />

            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                className="inline-flex max-w-[12rem] items-center gap-1.5 rounded-lg border border-surface-line bg-surface-bg px-2.5 py-1.5 text-sm font-semibold text-heading hover:border-teal-dark/50 disabled:cursor-default disabled:hover:border-surface-line"
                aria-label="Switch tenant"
                disabled={switching || otherTenants.length === 0}
              >
                <Building2 className="h-4 w-4 shrink-0 text-teal-dark" aria-hidden="true" />
                <span className="truncate">{me.tenant?.name ?? 'No tenant'}</span>
                {otherTenants.length > 0 && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />}
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-52 rounded-xl border border-surface-line bg-white p-1.5 shadow-soft-lg">
                  <DropdownMenu.Label className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted">Switch to</DropdownMenu.Label>
                  {otherTenants.map((t) => (
                    <DropdownMenu.Item
                      key={t.id}
                      className="cursor-pointer rounded-lg px-2.5 py-1.5 text-sm text-body outline-none data-[highlighted]:bg-teal-pale data-[highlighted]:text-heading"
                      onSelect={() => {
                        setSwitching(true);
                        onSwitchTenant(t.id!).finally(() => setSwitching(false));
                      }}
                    >
                      {t.name}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>

            {otherProduct && (
              <a
                href={`${otherProduct.url}/app`}
                className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-teal-dark hover:bg-teal-pale sm:inline-flex"
              >
                Open {otherProduct.name}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}

            <span className="relative rounded-lg p-1.5 text-body" role="status" aria-label={`Notifications: ${unreadCount ?? 0} unread`} data-testid="unread-count">
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadCount ? (
                <span className="absolute -right-0.5 -top-0.5 min-w-[1.125rem] rounded-full bg-error px-1 text-center text-[11px] font-bold leading-[1.125rem] text-white" aria-hidden="true">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </span>

            <div className="hidden items-center gap-2 border-l border-surface-line pl-3 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-xs font-bold text-white" aria-hidden="true">
                {initials(me.user?.name)}
              </span>
              <span className="max-w-[10rem] truncate text-sm font-medium text-heading" data-testid="user-name">
                {me.user?.name}
              </span>
            </div>
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-body hover:bg-surface-bg" onClick={onLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="flex-1 px-3 py-5 focus:outline-none sm:px-5">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export function HomePage({ me, product }: { me: Me; product: Product }) {
  const roles = (me.roles ?? []).map((r) => r.role).join(', ') || 'no role';
  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-navy px-6 py-8 text-white shadow-soft-md sm:px-8">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-teal/20" aria-hidden="true" />
        <div className="relative">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal-bright">{me.tenant?.name}</p>
          <h1 className="mt-2 text-3xl font-bold text-white">
            Welcome back{me.user?.name ? `, ${me.user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-2 text-sm text-white/80">
            Signed in to {me.tenant?.name} as {roles}.
          </p>
        </div>
      </section>
      <p className="text-sm text-muted">Choose an area from the menu to get started in {PRODUCT_NAMES[product]}.</p>
    </div>
  );
}

/**
 * Full-page frame for sign-in redirects, the callback and profile loading. Sign-in itself happens on the identity
 * provider (Keycloak, OIDC + PKCE), so this page holds only a status line; it never asks for a password.
 */
export function AuthScreen({ product, children, busy = true }: { product: Product; children: ReactNode; busy?: boolean }) {
  return (
    <main className="flex min-h-screen bg-surface-bg font-sans">
      <section className="relative hidden w-[44%] flex-col justify-between overflow-hidden bg-navy p-10 text-white lg:flex" aria-hidden="true">
        <div className="absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-teal/15" />
        <div className="absolute -right-20 top-24 h-64 w-64 rounded-full bg-accent/15" />
        <div className="relative flex items-center gap-2.5">
          <VertexMark />
          <span className="text-lg font-extrabold tracking-[0.14em]">VERTEX</span>
        </div>
        <div className="relative">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal-bright">{PRODUCT_NAMES[product]}</p>
          <p className="mt-3 max-w-sm text-3xl font-bold leading-tight">{PRODUCT_TAGLINE[product]}, on one secure platform.</p>
        </div>
        <p className="relative text-xs text-white/60">Single sign-on · role-based access · audited</p>
      </section>
      <section className="flex flex-1 items-center justify-center p-6">
        <div className="vx-card w-full max-w-sm p-8 text-center text-sm text-body">
          <div className="mb-4 flex justify-center lg:hidden">
            <VertexMark />
          </div>
          {busy && <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-teal-pale border-t-teal-dark" aria-hidden="true" />}
          {children}
        </div>
      </section>
    </main>
  );
}

/** Pages that later backlog items build. */
export function NotBuiltYet({ title }: { title: string }) {
  return (
    <div className="vx-card mx-auto mt-6 max-w-xl px-6 py-10 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">This area is part of a later backlog item.</p>
    </div>
  );
}

/**
 * Shown when the active tenant does not license this app's product (FT-SH-01; the API also refuses those routes
 * with 403 PRODUCT_NOT_LICENSED). Offers the other product's app when that one is licensed.
 */
export function ProductNotLicensed({ product, me, otherProduct, onLogout }: { product: Product; me: Me; otherProduct?: ProductLink; onLogout: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-bg p-6 font-sans">
      <div className="vx-card w-full max-w-lg p-8">
        <VertexMark />
        <h1 className="mt-4 text-2xl font-semibold">{PRODUCT_NAMES[product]} is not enabled</h1>
        <p className="mt-2 text-sm text-body">{me.tenant?.name ?? 'Your organisation'} does not have {PRODUCT_NAMES[product]}.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {otherProduct && (
            <a href={`${otherProduct.url}/app`} className="rounded-lg bg-teal-dark px-4 py-2 text-sm font-semibold text-white hover:bg-navy-600">
              Go to {otherProduct.name}
            </a>
          )}
          <button type="button" className="rounded-lg border border-surface-line px-4 py-2 text-sm font-medium text-body hover:bg-surface-bg" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}
