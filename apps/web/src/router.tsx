/**
 * Route areas (docs/08-ux/INFORMATION_ARCHITECTURE.md): /app (staff), /portal, /field, /fm-portal, /pay/{token}.
 * Protected areas redirect to /login?returnTo=<deep link>; after sign-in the user returns to that link.
 */
import type { Me } from '@vertex/contracts';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type RouterHistory,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { Api } from './api/client';
import { type Auth, safeReturnTo } from './auth/auth';
import { AppShell, HomePage, NotBuiltYet } from './shell/AppShell';

export interface RouterContext {
  auth: Auth;
  api: Api;
  queryClient: QueryClient;
}

const root = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });

/** beforeLoad for protected areas: no valid session → /login with the deep link. */
async function requireSession({ context, location }: { context: RouterContext; location: { href: string } }) {
  const s = await context.auth.session();
  if (!s || s.expired) throw redirect({ to: '/login', search: { returnTo: location.href } });
}

const indexRoute = createRoute({ getParentRoute: () => root, path: '/', beforeLoad: () => { throw redirect({ to: '/app' }); } });

const loginRoute = createRoute({
  getParentRoute: () => root,
  path: '/login',
  validateSearch: (s: Record<string, unknown>) => ({ returnTo: safeReturnTo(s.returnTo) }),
  component: function Login() {
    const { returnTo } = useSearch({ from: '/login' });
    const { auth } = loginRoute.useRouteContext();
    const started = useRef(false);
    useEffect(() => {
      if (started.current) return;
      started.current = true;
      void auth.login(returnTo);
    }, [auth, returnTo]);
    return <p role="status">Redirecting to sign in…</p>;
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
        .then((to) => router.history.replace(to))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }, [auth, router]);
    return error ? <p role="alert">Sign-in failed: {error}</p> : <p role="status">Signing in…</p>;
  },
});

function useMe() {
  const { api } = appRoute.useRouteContext();
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data, error } = await api.GET('/me');
      if (error || !data) throw new Error('Could not load your profile');
      return data;
    },
  });
}

const appRoute = createRoute({
  getParentRoute: () => root,
  path: '/app',
  beforeLoad: requireSession,
  component: function StaffApp() {
    const { auth, api } = appRoute.useRouteContext();
    const me = useMe();
    const qc = useQueryClient();
    const router = useRouter();
    if (me.isPending) return <p role="status">Loading…</p>;
    if (me.isError) return <p role="alert">{me.error.message}</p>;
    return (
      <AppShell
        me={me.data}
        onLogout={() => void auth.logout()}
        onSwitchTenant={async (tenantId) => {
          const { error } = await api.POST('/me/tenant-switch', { body: { tenantId } });
          if (error) return;
          await auth.refresh(router.state.location.href);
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
    return me ? <HomePage me={me} /> : null;
  },
});

const appAny = createRoute({
  getParentRoute: () => appRoute,
  path: '$',
  component: function Area() {
    const { _splat } = useParams({ from: '/app/$' });
    return <NotBuiltYet title={_splat ?? ''} />;
  },
});

const protectedArea = (path: string, title: string) =>
  createRoute({ getParentRoute: () => root, path, beforeLoad: requireSession, component: () => <NotBuiltYet title={title} /> });

const portalRoute = protectedArea('/portal', 'Owner portal');
const fieldRoute = protectedArea('/field', 'Field app');
const fmPortalRoute = protectedArea('/fm-portal', 'FM customer portal');
const payRoute = createRoute({
  getParentRoute: () => root,
  path: '/pay/$token',
  component: () => <NotBuiltYet title="Pay levy" />,
});

const routeTree = root.addChildren([indexRoute, loginRoute, callbackRoute, appRoute.addChildren([appHome, appAny]), portalRoute, fieldRoute, fmPortalRoute, payRoute]);

export function buildRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({ routeTree, context, history, defaultNotFoundComponent: () => <NotBuiltYet title="Page not found" /> });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof buildRouter>;
  }
}

export { QueryClient, QueryClientProvider, useNavigate };
