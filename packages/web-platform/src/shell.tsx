/**
 * AppShell (docs/08-ux/COMPONENTS.md, NAVIGATION.md): left sidebar with the product's sections, top bar with tenant
 * switcher, a link to the other Vertex product when the tenant licenses it, and a notifications placeholder.
 * Shared by both product apps. Layout is PROPOSED — Urbanise's staff UI is UNKNOWN.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { Me } from '@vertex/contracts';
import { Link, Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import type { Auth } from './auth';
import { PRODUCT_NAMES, type Product } from './config';
import { type MenuSection, visibleMenu } from './menu';
import { AiAssistantPanel } from './ai-assistant';

export interface ProductLink {
  product: Product;
  name: string;
  url: string;
}

export interface AppShellProps {
  product: Product;
  me: Me;
  auth: Auth;
  apiBaseUrl: string;
  sections: MenuSection[];
  /** The other product's app, shown only when the active tenant licenses it. */
  otherProduct?: ProductLink;
  /** Unread in-app notifications (VX-009); undefined while loading. */
  unreadCount?: number;
  onSwitchTenant: (tenantId: string) => Promise<void>;
  onLogout: () => void;
}

export function AppShell({ product, me, auth, apiBaseUrl, sections, otherProduct, unreadCount, onSwitchTenant, onLogout }: AppShellProps) {
  const visible = visibleMenu(me, sections);
  const [switching, setSwitching] = useState(false);
  const otherTenants = (me.tenants ?? []).filter((t) => t.id !== me.tenant?.id);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900" data-product={product}>
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block" aria-label="Main navigation">
        <div className="px-4 py-4 text-lg font-semibold">
          <Link to="/app">{PRODUCT_NAMES[product]}</Link>
        </div>
        <nav>
          {visible.map((s) => (
            <section key={s.id} aria-labelledby={`nav-${s.id}`} className="mb-4">
              <h2 id={`nav-${s.id}`} className="px-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {s.label}
              </h2>
              <ul>
                {s.items.map((i) => (
                  <li key={i.to}>
                    <Link to={i.to} className="block px-4 py-1.5 text-sm hover:bg-slate-100" activeProps={{ className: 'bg-slate-100 font-medium' }}>
                      {i.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2" role="banner">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className="rounded border border-slate-300 px-3 py-1 text-sm" aria-label="Switch tenant" disabled={switching || otherTenants.length === 0}>
              {me.tenant?.name ?? 'No tenant'}
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="min-w-48 rounded border border-slate-200 bg-white p-1 shadow">
                {otherTenants.map((t) => (
                  <DropdownMenu.Item
                    key={t.id}
                    className="cursor-pointer rounded px-2 py-1 text-sm outline-none data-[highlighted]:bg-slate-100"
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
          <div className="flex-1" />
          {otherProduct && (
            <a href={`${otherProduct.url}/app`} className="rounded px-2 py-1 text-sm underline">
              Open {otherProduct.name}
            </a>
          )}
          <span className="rounded px-2 py-1 text-sm" role="status" aria-label={`Notifications: ${unreadCount ?? 0} unread`} data-testid="unread-count">
            🔔{unreadCount ? <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs text-white">{unreadCount}</span> : null}
          </span>
          <span className="text-sm" data-testid="user-name">
            {me.user?.name}
          </span>
          {me.permissions?.includes('ai.assistant.use') && <AiAssistantPanel product={product} apiBaseUrl={apiBaseUrl} auth={auth} />}
          <button type="button" className="rounded px-2 py-1 text-sm underline" onClick={onLogout}>
            Sign out
          </button>
        </header>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function HomePage({ me, product }: { me: Me; product: Product }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">{PRODUCT_NAMES[product]}</h1>
      <p className="mt-2 text-sm text-slate-600">
        Signed in to {me.tenant?.name} as {(me.roles ?? []).map((r) => r.role).join(', ') || 'no role'}.
      </p>
    </div>
  );
}

/** Pages that later backlog items build. */
export function NotBuiltYet({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">This area is part of a later backlog item.</p>
    </div>
  );
}

/**
 * Shown when the active tenant does not license this app's product (FT-SH-01; the API also refuses those routes
 * with 403 PRODUCT_NOT_LICENSED). Offers the other product's app when that one is licensed.
 */
export function ProductNotLicensed({ product, me, otherProduct, onLogout }: { product: Product; me: Me; otherProduct?: ProductLink; onLogout: () => void }) {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-semibold">{PRODUCT_NAMES[product]} is not enabled</h1>
      <p className="mt-2 text-sm text-slate-600">{me.tenant?.name ?? 'Your organisation'} does not have {PRODUCT_NAMES[product]}.</p>
      <div className="mt-4 flex gap-3">
        {otherProduct && (
          <a href={`${otherProduct.url}/app`} className="rounded bg-blue-700 px-3 py-1 text-white">
            Go to {otherProduct.name}
          </a>
        )}
        <button type="button" className="rounded px-3 py-1 underline" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </main>
  );
}
