/**
 * Root component of a product web app: OIDC PKCE login, role- and licence-aware navigation, generated API client.
 * apps/vertex-strata and apps/vertex-fm render this with their own ProductDefinition and runtime config.
 */
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import { type Api, createApi } from './api';
import type { Auth } from './auth';
import type { RuntimeConfig } from './config';
import { type ProductDefinition, QueryClient, QueryClientProvider, buildProductRouter } from './router';

export interface ProductAppProps {
  definition: ProductDefinition;
  config: Pick<RuntimeConfig, 'apiBaseUrl' | 'appUrls'>;
  auth: Auth;
  history?: RouterHistory;
  fetch?: typeof fetch;
}

/**
 * Every sign-out path goes through auth.logout, so the product's onSignOut runs whichever button was used. Runs it
 * before the redirect; a failure in it never blocks signing out. The rest of `auth` is unchanged (delegated).
 */
export function withSignOut(auth: Auth, onSignOut: (() => void) | undefined): Auth {
  if (!onSignOut) return auth;
  const wrapped: Auth = Object.create(auth);
  wrapped.logout = async () => {
    try {
      onSignOut();
    } finally {
      await auth.logout();
    }
  };
  return wrapped;
}

/**
 * Sign-out also ends the session on the server (POST /me/logout: revokes it and records it in sessions_audit) before
 * the identity-provider redirect. A failure or a slow API never blocks signing out (2 s limit).
 */
export function withServerLogout(auth: Auth, api: Api): Auth {
  const wrapped: Auth = Object.create(auth);
  wrapped.logout = async () => {
    try {
      await Promise.race([api.POST('/me/logout'), new Promise((resolve) => setTimeout(resolve, 2_000))]);
    } catch {
      // Signing out locally and at the identity provider still happens.
    } finally {
      await auth.logout();
    }
  };
  return wrapped;
}

export function ProductApp({ definition, config, auth: baseAuth, history, fetch: fetchImpl }: ProductAppProps) {
  const [{ router, queryClient }] = useState(() => {
    const auth = withSignOut(baseAuth, definition.onSignOut);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // eslint-disable-next-line prefer-const -- assigned after the API is built, used by its 401 handler
    let r: ReturnType<typeof buildProductRouter>;
    const api = createApi({
      auth,
      baseUrl: config.apiBaseUrl,
      fetch: fetchImpl,
      // Expired or revoked session: back to sign-in, then to the page the user was on. Parallel requests can all get
      // 401; only the first redirects, otherwise a later one (fired from /login) would replace the deep link.
      onUnauthenticated: () => {
        if (r.state.location.pathname === '/login' || r.state.location.pathname === '/auth/callback') return;
        void r.navigate({ to: '/login', search: { returnTo: r.state.location.href } });
      },
      // Staff without two-step verification, or a sensitive action needing a fresh one (P0-05): explain and offer
      // to set it up or sign in again. Only the first of several parallel 403s navigates.
      onMfaRequired: (code) => {
        if (r.state.location.pathname === '/mfa') return;
        void r.navigate({ to: '/mfa', search: { returnTo: r.state.location.href, reason: code === 'STEP_UP_MFA_REQUIRED' ? 'step-up' : 'required' } });
      },
    });
    r = buildProductRouter(definition, config.appUrls, { auth: withServerLogout(auth, api), api, queryClient }, history);
    return { router: r, queryClient };
  });

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
