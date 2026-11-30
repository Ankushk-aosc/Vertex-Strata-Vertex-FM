/**
 * Router shared by the product apps. The platform owns sign-in (/login, /auth/callback), the session guard, the
 * staff shell at /app with the product-licence gate, and the shared areas (/app/common/*, /app/settings/*).
 * Each product app adds its own routes: product pages under /app and its own top-level areas
 * (docs/08-ux/INFORMATION_ARCHITECTURE.md — Strata: /portal, /pay/{token}; FM: /field, /fm-portal).
 * Protected areas redirect to /login?returnTo=<deep link>; after sign-in the user returns to that link.
 */
import type { Me } from '@vertex/contracts';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type AnyRoute,
  type RouterHistory,
  Navigate,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
  useParams,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { type ComponentType, useEffect, useRef, useState } from 'react';
import type { Api } from './api';
import { type Auth, safeReturnTo } from './auth';
import { PRODUCT_NAMES, PRODUCTS, type Product, type RuntimeConfig } from './config';
import { type MenuSection, SHARED_SECTIONS, isLicensed } from './menu';
import { AppShell, type AppShellProps, AuthScreen, HomePage, NotBuiltYet, ProductNotLicensed, type ProductLink } from './shell';

export interface RouterContext {
  auth: Auth;
  api: Api;
  queryClient: QueryClient;
}

/** What a product app contributes. Everything else comes from the platform. */
export interface ProductDefinition {
  product: Product;
  /** The product's own menu section(s); the shared sections are appended by the platform. */
  sections: MenuSection[];
  /** Product routes. `app` is the /app shell (children render inside it); `root` is for top-level areas. */
  routes?: (parents: ProductRouteParents) => { app?: AnyRoute[]; root?: AnyRoute[] };
  /**
   * Runs on every sign-out from this app (the shell, the error screens and the product's own buttons), before the
   * redirect to the identity provider. For data the product keeps on the device that must not outlive the session.
   */
  onSignOut?: () => void;
  /**
   * The product's own staff shell (its approved visual design). It gets the same props as the platform AppShell and
   * must render <Outlet /> for the page. Without it the platform AppShell is used.
   */
  shell?: ComponentType<AppShellProps>;
  /**
   * The product's own sign-in landing page. Without it /login goes straight to the identity provider; with it the
   * page is shown and `onSignIn` starts the identity-provider sign-in. The page never takes a password itself.
   */
  loginScreen?: ComponentType<SignInScreenProps>;
  /**
   * Where /app sends a user whose work is not in the staff console (e.g. owners to /portal, technicians to /field).
   * Return undefined to show the normal home page.
   */
  homeFor?: (me: Me) => string | undefined;
}

export interface SignInScreenProps {
  product: Product;
  onSignIn: () => void;
}

export interface ProductRouteParents {
  root: AnyRoute;
  app: AnyRoute;
  /** beforeLoad guard for protected top-level areas. */
  requireSession: typeof requireSession;
}

/** beforeLoad for protected areas: no valid session → /login with the deep link. */
export async function requireSession({ context, location }: { context: RouterContext; location: { href: string } }) {
  const s = await context.auth.session();
  if (!s || s.expired) throw redirect({ to: '/login', search: { returnTo: location.href } });
}

const otherProductLink = (product: Product, me: Me, appUrls: RuntimeConfig['appUrls']): ProductLink | undefined => {
  const other = PRODUCTS.find((p) => p !== product && isLicensed(me, p));
  return other ? { product: other, name: PRODUCT_NAMES[other], url: appUrls[other] } : undefined;
};

export function buildProductRouter(def: ProductDefinition, appUrls: RuntimeConfig['appUrls'], context: RouterContext, history?: RouterHistory) {
  const root = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });
  const sections = [...def.sections, ...SHARED_SECTIONS];

  const indexRoute = createRoute({
    getParentRoute: () => root,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/app' });
    },
  });

  const loginRoute = createRoute({
    getParentRoute: () => root,
    path: '/login',
    validateSearch: (s: Record<string, unknown>) => ({ returnTo: safeReturnTo(s.returnTo) }),
    component: function Login() {
      const { returnTo } = useSearch({ strict: false }) as { returnTo: string };
      const { auth } = loginRoute.useRouteContext();
      const started = useRef(false);
      const Landing = def.loginScreen;
      useEffect(() => {
        if (Landing || started.current) return;
        started.current = true;
        void auth.login(returnTo);
      }, [Landing, auth, returnTo]);
      if (Landing) return <Landing product={def.product} onSignIn={() => void auth.login(returnTo)} />;
      return (
        <AuthScreen product={def.product}>
          <p role="status">Redirecting to sign in…</p>
        </AuthScreen>
      );
    },
  });

  // Magic-link invites (GAP-02, BACKEND_AUDIT B13): the emailed link lands here. Public: the invited person has no
  // session yet. Accepting grants the invite's roles; they then sign in through the normal /login flow.
  const inviteRoute = createRoute({
    getParentRoute: () => root,
    path: '/invite/accept',
    validateSearch: (s: Record<string, unknown>) => ({ token: typeof s.token === 'string' ? s.token : '' }),
    component: function AcceptInvite() {
      const { token } = useSearch({ strict: false }) as { token: string };
      const { api } = inviteRoute.useRouteContext();
      const [state, setState] = useState<{ status: 'working' | 'accepted' | 'error'; message?: string }>({ status: token ? 'working' : 'error', message: token ? undefined : 'This invitation link is incomplete. Open the link from your email again.' });
      const started = useRef(false);
      useEffect(() => {
        if (!token || started.current) return;
        started.current = true;
        void api.POST('/identity/invites/accept', { body: { token } }).then(({ error, response }: { error?: unknown; response: Response }) => {
          if (!error) return setState({ status: 'accepted' });
          const status = response.status;
          setState({
            status: 'error',
            message:
              status === 409
                ? 'This invitation has already been used. Sign in to continue.'
                : status === 410
                  ? 'This invitation has expired. Ask your administrator to send a new one.'
                  : status === 404
                    ? 'We couldn’t find this invitation. Check the link, or ask your administrator to send a new one.'
                    : ((error as { detail?: string }).detail ?? 'The invitation could not be accepted. Try again later.'),
          });
        });
      }, [api, token]);
      return (
        <AuthScreen product={def.product} busy={state.status === 'working'}>
          {state.status === 'working' ? (
            <p role="status">Accepting your invitation…</p>
          ) : state.status === 'accepted' ? (
            <div className="space-y-4">
              <p role="status">Invitation accepted. Sign in to get started.</p>
              <a href="/login?returnTo=%2Fapp" className="vx-btn vx-btn-primary w-full">
                Sign in
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              <p role="alert">{state.message}</p>
              <a href="/login?returnTo=%2Fapp" className="vx-btn vx-btn-secondary w-full">
                Sign in
              </a>
            </div>
          )}
        </AuthScreen>
      );
    },
  });

  // Two-step verification (P0-05). The API refuses staff tokens without MFA (403 MFA_REQUIRED) and sensitive actions
  // without a fresh one (403 STEP_UP_MFA_REQUIRED); the API client sends the user here. Nothing redirects on its own,
  // so a user who cannot complete it is never caught in a redirect loop.
  const mfaRoute = createRoute({
    getParentRoute: () => root,
    path: '/mfa',
    validateSearch: (s: Record<string, unknown>) => ({ returnTo: safeReturnTo(s.returnTo), reason: s.reason === 'step-up' ? ('step-up' as const) : ('required' as const) }),
    component: function TwoStep() {
      const { returnTo, reason } = useSearch({ strict: false }) as { returnTo: string; reason: 'required' | 'step-up' };
      const { auth } = mfaRoute.useRouteContext();
      return (
        <AuthScreen product={def.product} busy={false}>
          <div className="space-y-4 text-left">
            <h1 className="text-lg font-semibold text-heading">{reason === 'step-up' ? 'Confirm it’s you' : 'Two-step verification is required'}</h1>
            {reason === 'step-up' ? (
              <p>This action needs a recent two-step verification. Sign in again with your authenticator app, then repeat the action.</p>
            ) : (
              <p>Staff accounts must use an authenticator app when signing in. Set one up now, or sign in again with the one you already use.</p>
            )}
            {reason === 'required' && (
              <button type="button" className="vx-btn vx-btn-primary w-full" onClick={() => void auth.verify(returnTo, 'enrol')}>
                Set up authenticator app
              </button>
            )}
            <button type="button" className={`vx-btn ${reason === 'step-up' ? 'vx-btn-primary' : 'vx-btn-secondary'} w-full`} onClick={() => void auth.verify(returnTo, 'verify')}>
              Sign in again with authenticator
            </button>
            <button type="button" className="vx-btn vx-btn-secondary w-full" onClick={() => void auth.logout()}>
              Sign out
            </button>
          </div>
        </AuthScreen>
      );
    },
  });

  const callbackRoute = createRoute({
    getParentRoute: () => root,
    path: '/auth/callback',
    component: function Callback() {
      const { auth } = callbackRoute.useRouteContext();
      const router = useRouter();
      const [error, setError] = useState<string>();
      const done = useRef(false);
      useEffect(() => {
        if (done.current) return;
        done.current = true;
        auth
          .completeLogin()
          .then((to: string) => router.history.replace(to))
          .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
      }, [auth, router]);
      // A failed return from the identity provider (an expired or reused sign-in, another tab, a forged link) is not a
      // dead end: the user is told what happened in plain words and can start a fresh sign-in (QA audit 2026-11-29).
      if (!error) return <AuthScreen product={def.product}><p role="status">Signing in…</p></AuthScreen>;
      return (
        <AuthScreen product={def.product} busy={false}>
          <div role="alert" className="space-y-3">
            <p className="font-semibold">We couldn’t finish signing you in.</p>
            <p className="text-sm">This can happen when the sign-in page was left open too long or used in another tab. Please sign in again.</p>
          </div>
          <button type="button" className="mt-4 rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white" onClick={() => void auth.login('/app')}>
            Sign in again
          </button>
          <details className="mt-4 text-xs text-muted">
            <summary>Details</summary>
            <p>{error}</p>
          </details>
        </AuthScreen>
      );
    },
  });

  const appRoute = createRoute({
    getParentRoute: () => root,
    path: '/app',
    beforeLoad: requireSession,
    component: function StaffApp() {
      const { auth, api } = appRoute.useRouteContext();
      const qc = useQueryClient();
      const router = useRouter();
      // In-app notifications bell (VX-009): the unread count refreshes every 2 s (NOT-10).
      const unread = useQuery({
        queryKey: ['notifications', 'unread'],
        queryFn: async () => (await api.GET('/notifications/unread-count')).data?.unread ?? 0,
        refetchInterval: 2_000,
      });
      const me = useQuery({
        queryKey: ['me'],
        queryFn: async () => {
          const { data, error } = await api.GET('/me');
          if (error || !data) throw new Error('Could not load your profile');
          return data;
        },
      });
      if (me.isPending)
        return (
          <AuthScreen product={def.product}>
            <p role="status">Loading…</p>
          </AuthScreen>
        );
      if (me.isError)
        return (
          <AuthScreen product={def.product}>
            <p role="alert">{me.error.message}</p>
          </AuthScreen>
        );
      const other = otherProductLink(def.product, me.data, appUrls);
      if (!isLicensed(me.data, def.product)) return <ProductNotLicensed product={def.product} me={me.data} otherProduct={other} onLogout={() => void auth.logout()} />;
      const Shell = def.shell ?? AppShell;
      return (
        <Shell
          product={def.product}
          me={me.data}
          sections={sections}
          otherProduct={other}
          unreadCount={unread.data}
          onLogout={() => void auth.logout()}
          onSwitchTenant={async (tenantId) => {
            const { error } = await api.POST('/me/tenant-switch', { body: { tenantId } });
            if (error) return;
            await auth.refresh(router.state.location.href);
            // Leave the page: its local state (tables, open details) belongs to the previous tenant. Then drop every
            // cached query so nothing from that tenant is shown again.
            await router.navigate({ to: '/app' });
            qc.clear();
            await qc.invalidateQueries();
          }}
        />
      );
    },
  });

  const appHome = createRoute({
    getParentRoute: () => appRoute,
    path: '/',
    component: function Home() {
      const me = useQueryClient().getQueryData<Me>(['me']);
      if (!me) return null;
      const elsewhere = def.homeFor?.(me);
      if (elsewhere) return <Navigate to={elsewhere} replace />;
      return <HomePage me={me} product={def.product} />;
    },
  });

  // Areas not built yet (shared and product) render a placeholder inside the shell.
  const appAny = createRoute({
    getParentRoute: () => appRoute,
    path: '$',
    component: function Area() {
      const { _splat } = useParams({ strict: false }) as { _splat?: string };
      return <NotBuiltYet title={_splat ?? ''} />;
    },
  });

  const product = def.routes?.({ root, app: appRoute, requireSession }) ?? {};
  const routeTree = root.addChildren([indexRoute, loginRoute, inviteRoute, mfaRoute, callbackRoute, appRoute.addChildren([appHome, ...(product.app ?? []), appAny]), ...(product.root ?? [])]);

  return createRouter({ routeTree, context, history, defaultNotFoundComponent: () => <NotBuiltYet title="Page not found" /> });
}

/** A protected top-level area that a later backlog item builds (e.g. /portal, /field). */
export function placeholderArea(parents: ProductRouteParents, path: string, title: string, opts: { public?: boolean } = {}) {
  return createRoute({
    getParentRoute: () => parents.root,
    path,
    ...(opts.public ? {} : { beforeLoad: parents.requireSession }),
    component: () => <NotBuiltYet title={title} />,
  });
}

/**
 * A built top-level area outside the staff shell (e.g. the owner portal /portal, the public pay page /pay/$token).
 * Protected (session required, deep link kept) unless `public`.
 */
export function areaPage(parents: ProductRouteParents, path: string, component: () => JSX.Element | null, opts: { public?: boolean } = {}) {
  return createRoute({
    getParentRoute: () => parents.root,
    path,
    ...(opts.public ? {} : { beforeLoad: parents.requireSession }),
    component,
  });
}

/** A product page inside the /app staff shell (e.g. /app/fm/work-orders). */
export function appPage(parents: ProductRouteParents, path: string, component: () => JSX.Element | null) {
  return createRoute({ getParentRoute: () => parents.app, path, component });
}

/** The typed API client of the running app (router context). */
export function useApi(): Api {
  return (useRouter().options.context as RouterContext).api;
}

export { QueryClient, QueryClientProvider, useMutation, useParams, useQuery, useQueryClient, useRouter };
