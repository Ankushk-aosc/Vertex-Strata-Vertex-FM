/**
 * Vertex Strata staff shell in the approved design (FE-01, vertex-strata approved frontend): dark navy sidebar with
 * primary modules, a white top bar, and the active module's sub-modules as tabs above the page. Everything shown
 * comes from the signed-in session: the user, tenant, permissions (menu), unread notifications and the link to
 * Vertex FM when the tenant licenses it. Plugged into the platform through ProductDefinition.shell.
 */
import { type AppShellProps, Link, type MenuSection, Outlet, visibleMenu, useRouterState } from '@vertex/web-platform';
import { Bell, Building2, ChevronDown, ChevronRight, ExternalLink, LogOut, type LucideIcon, Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MODULE_META, TAB_ICONS, isSoon } from './strata-nav';

const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

const initials = (name?: string) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

const ROLE_LABELS: Record<string, string> = {
  tenant_admin: 'Tenant administrator',
  strata_manager: 'Strata manager',
  strata_accountant: 'Strata accountant',
  committee_member: 'Committee member',
  owner: 'Owner',
  occupier: 'Occupier',
  auditor: 'Auditor',
  platform_admin: 'Platform administrator',
};

const matches = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

/** The section and item that own the current path (longest match). */
export function activeOf(sections: MenuSection[], pathname: string) {
  let best: { section: MenuSection; to: string; label: string } | undefined;
  for (const s of sections) for (const i of s.items) if (matches(pathname, i.to) && (!best || i.to.length > best.to.length)) best = { section: s, to: i.to, label: i.label };
  return best;
}

function VertexLogo() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#0D4775" />
      <path d="M8 9l8 15 8-15" fill="none" stroke="#00B5A4" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SidebarLink({ to, label, icon: Icon, active, onNavigate }: { to: string; label: string; icon: LucideIcon; active: boolean; onNavigate: () => void }) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all',
        active ? 'border-[#00B5A4] bg-[#00B5A4]/15 font-bold text-white' : 'border-transparent text-white/80 hover:bg-white/5 hover:text-white',
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0 transition-colors', active ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white')} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function StrataShell({ product, me, sections, otherProduct, unreadCount, onSwitchTenant, onLogout }: AppShellProps) {
  const visible = visibleMenu(me, sections);
  // Shared "common" items are placed inside the Strata modules (approved IA), so the shared section is not repeated.
  const modules = visible.filter((s) => s.id !== 'common' && s.id !== 'settings');
  const admin = visible.find((s) => s.id === 'settings');
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = activeOf([...modules, ...(admin ? [admin] : [])], pathname);
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const otherTenants = (me.tenants ?? []).filter((t) => t.id !== me.tenant?.id);
  const role = me.roles?.map((r) => (r.role ? (ROLE_LABELS[r.role] ?? r.role) : undefined)).find(Boolean);

  useEffect(() => {
    setNavOpen(false);
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!navOpen && !menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setNavOpen(false);
      setMenuOpen(false);
    };
    const onDown = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [navOpen, menuOpen]);

  const meta = active ? MODULE_META[active.section.id] : undefined;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F4F8FC] p-0 font-sans text-[#334B68] antialiased sm:p-2.5" data-product={product}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[#0A2540] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
        Skip to main content
      </a>
      {navOpen && <div className="fixed inset-0 z-40 bg-[#061D33]/80 backdrop-blur-sm lg:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />}

      <aside
        id="main-navigation"
        aria-label="Main navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[216px] min-w-[216px] select-none flex-col overflow-hidden bg-[#0A2540] text-[13px] text-white shadow-xl transition-transform duration-200 lg:static lg:translate-x-0 lg:shadow-none sm:rounded-2xl',
          navOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#123659]/30 px-4 pb-2 pt-3">
          <Link to="/app" className="flex items-center gap-2.5 rounded-lg" aria-label="Vertex Strata home">
            <VertexLogo />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-extrabold tracking-[0.12em] text-white">VERTEX</span>
              <span className="text-[11px] font-semibold tracking-wide text-[#00B5A4]">Strata</span>
            </span>
          </Link>
          <button type="button" onClick={() => setNavOpen(false)} className="rounded p-1 text-white/70 hover:bg-[#123659] hover:text-white lg:hidden" aria-label="Close menu">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col space-y-1 overflow-y-auto px-2.5 pb-4 pt-3" aria-label="Modules">
          <h2 className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-white/60">Modules</h2>
          {modules.map((s) => {
            const m = MODULE_META[s.id];
            return <SidebarLink key={s.id} to={s.items[0]!.to} label={m?.sidebarLabel ?? s.label} icon={m?.icon ?? Building2} active={active?.section.id === s.id} onNavigate={() => setNavOpen(false)} />;
          })}
          {admin && (
            <div className="mt-2 space-y-1 border-t border-[#123659]/60 pt-2.5">
              <h2 className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/60">Administration</h2>
              {admin.items.map((i) => (
                <SidebarLink key={i.to} to={i.to} label={i.label} icon={TAB_ICONS[i.to] ?? Building2} active={active?.to === i.to} onNavigate={() => setNavOpen(false)} />
              ))}
            </div>
          )}
        </nav>
        <div className="shrink-0 border-t border-[#123659]/60 px-4 py-3 text-[11px] text-white/60">{me.tenant?.name}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#F4F8FC]">
        <div className="px-3 pb-0 pt-2.5 sm:px-6">
          <header role="banner" className="z-30 mx-auto mb-3.5 flex max-w-[1440px] select-none items-center justify-between gap-4 rounded-xl border border-[#E5EEF5] bg-white px-4 py-2 shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                className="shrink-0 rounded-lg border border-[#E5EEF5] bg-[#F4F8FC] p-1.5 text-[#334B68] hover:bg-[#EAF3F8] lg:hidden"
                aria-label="Open menu"
                aria-expanded={navOpen}
                aria-controls="main-navigation"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
                <ol className="flex items-center gap-1.5 text-xs">
                  <li className="font-medium text-[#71849A]">Vertex Strata</li>
                  {active && (
                    <>
                      <li aria-hidden="true">
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </li>
                      <li className="font-medium text-[#71849A]">{meta?.name ?? active.section.label}</li>
                      <li aria-hidden="true">
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </li>
                      <li className="truncate font-bold text-[#102747]" aria-current="page">
                        {active.label}
                      </li>
                    </>
                  )}
                </ol>
              </nav>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-3">
              {otherProduct && (
                <a href={`${otherProduct.url}/app`} className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#008F87] hover:bg-[#DDF5F4] sm:inline-flex">
                  Open {otherProduct.name}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              <span className="relative rounded-lg p-1.5 text-slate-600" role="status" aria-label={`Notifications: ${unreadCount ?? 0} unread`} data-testid="unread-count">
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount ? (
                  <span className="absolute -right-0.5 -top-0.5 min-w-[1rem] rounded-full bg-[#00B5A4] px-1 text-center text-[10px] font-bold leading-4 text-white" aria-hidden="true">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                ) : null}
              </span>
              <div className="h-6 w-px bg-[#E5EEF5]" aria-hidden="true" />
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className={cn('group flex items-center gap-2.5 rounded-lg px-1 py-0.5 transition', menuOpen ? 'bg-[#F4F8FC]' : 'hover:bg-[#F4F8FC]')}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-bold text-white" aria-hidden="true">
                    {initials(me.user?.name)}
                  </span>
                  <span className="hidden flex-col text-left leading-tight sm:flex">
                    <span className="max-w-[10rem] truncate text-xs font-bold text-[#102747]" data-testid="user-name">
                      {me.user?.name}
                    </span>
                    <span className="max-w-[10rem] truncate text-[10px] font-medium text-[#71849A]">{role ?? me.tenant?.name}</span>
                  </span>
                  <ChevronDown className={cn('h-3.5 w-3.5 text-slate-400 transition-transform', menuOpen && 'rotate-180 text-[#00B5A4]')} aria-hidden="true" />
                </button>
                {menuOpen && (
                  <div role="menu" aria-label="Account" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-[#D5E5F2] bg-white p-2.5 text-[#102747] shadow-[0_12px_28px_rgba(8,41,74,0.12)]">
                    <div className="mb-1.5 border-b border-[#F0F5FA] p-2 pb-2.5">
                      <div className="truncate text-xs font-bold">{me.user?.name}</div>
                      <div className="truncate text-[10px] font-semibold text-[#008F87]">{role}</div>
                      <div className="truncate text-[10px] text-slate-500">{me.user?.email}</div>
                    </div>
                    <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Organisation</div>
                    <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold">
                      <Building2 className="h-4 w-4 text-[#00B5A4]" aria-hidden="true" />
                      <span className="truncate">{me.tenant?.name ?? 'No tenant'}</span>
                    </div>
                    {otherTenants.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitem"
                        disabled={switching}
                        onClick={() => {
                          setSwitching(true);
                          onSwitchTenant(t.id!).finally(() => setSwitching(false));
                        }}
                        className="w-full rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-[#F4F8FC] disabled:opacity-60"
                      >
                        Switch to {t.name}
                      </button>
                    ))}
                    <div className="my-1 border-t border-[#F0F5FA]" />
                    <button type="button" role="menuitem" onClick={onLogout} className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50">
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        </div>

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto px-3 pb-6 focus:outline-none sm:px-6">
          <div className="mx-auto max-w-[1440px]">
            {active && meta && <SubModuleNav section={active.section} meta={meta} pathname={pathname} />}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function SubModuleNav({ section, meta, pathname }: { section: MenuSection; meta: { name: string; description: string }; pathname: string }) {
  if (section.items.length <= 1) return null;
  const current = activeOf([section], pathname)?.to;
  return (
    <div className="mb-3.5 select-none rounded-xl border border-[#E5EEF5] bg-white p-3.5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] sm:p-4">
      <div className="border-b border-[#F0F5FA] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-block h-3.5 w-1.5 shrink-0 rounded-full bg-[#00B5A4]" aria-hidden="true" />
          <p className="text-base font-black tracking-tight text-[#102747] sm:text-lg">{meta.name}</p>
        </div>
        <p className="mt-0.5 pl-3.5 text-xs font-medium leading-normal text-[#71849A]">{meta.description}</p>
      </div>
      <nav aria-label={`${meta.name} sections`} className="flex items-center gap-2 overflow-x-auto pt-2.5 [scrollbar-width:none]">
        {section.items.map((i) => {
          const on = current === i.to;
          const Icon = TAB_ICONS[i.to];
          return (
            <Link
              key={i.to}
              to={i.to}
              aria-current={on ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-bold transition-all',
                on ? 'border-[#00B5A4] bg-[#00B5A4] text-white shadow-[0_2px_8px_rgba(0,181,164,0.3)]' : 'border-[#E5EEF5] bg-[#F4F8FC] text-[#334B68] hover:border-[#CBD5E1] hover:bg-[#EAF3F8] hover:text-[#102747]',
              )}
            >
              {Icon && <Icon className={cn('h-3.5 w-3.5 shrink-0', on ? 'text-white' : 'text-[#00B5A4]')} aria-hidden="true" />}
              <span className="truncate">{i.label}</span>
              {isSoon(i.to) && <span className={cn('rounded px-1 text-[9px] font-bold uppercase', on ? 'bg-white/25 text-white' : 'bg-[#E5EEF5] text-[#71849A]')}>Soon</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
