/**
 * AppShell (docs/08-ux/COMPONENTS.md, NAVIGATION.md): left sidebar with product sections, top bar with tenant
 * switcher and a notifications placeholder. Layout is PROPOSED — Urbanise's staff UI is UNKNOWN.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { Me } from '@vertex/contracts';
import { Link, Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import { visibleMenu } from './menu';

export interface AppShellProps {
  me: Me;
  onSwitchTenant: (tenantId: string) => Promise<void>;
  onLogout: () => void;
}

export function AppShell({ me, onSwitchTenant, onLogout }: AppShellProps) {
  const sections = visibleMenu(me);
  const [switching, setSwitching] = useState(false);
  const otherTenants = (me.tenants ?? []).filter((t) => t.id !== me.tenant?.id);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block" aria-label="Main navigation">
        <div className="px-4 py-4 text-lg font-semibold">
          <Link to="/app">Vertex</Link>
        </div>
        <nav>
          {sections.map((s) => (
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
          {/* Notifications arrive with VX-008 / later items; placeholder only. */}
          <button type="button" className="rounded px-2 py-1 text-sm" aria-label="Notifications (coming soon)" disabled>
            🔔
          </button>
          <span className="text-sm" data-testid="user-name">
            {me.user?.name}
          </span>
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

export function HomePage({ me }: { me: Me }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">Home</h1>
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
