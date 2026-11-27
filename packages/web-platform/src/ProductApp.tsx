/**
 * Root component of a product web app: OIDC PKCE login, role- and licence-aware navigation, generated API client.
 * apps/vertex-strata and apps/vertex-fm render this with their own ProductDefinition and runtime config.
 */
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import { createApi } from './api';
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

export function ProductApp({ definition, config, auth, history, fetch: fetchImpl }: ProductAppProps) {
  const [{ router, queryClient }] = useState(() => {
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
    });
    r = buildProductRouter(definition, config.appUrls, { auth, api, apiBaseUrl: config.apiBaseUrl, queryClient }, history);
    return { router: r, queryClient };
  });

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
