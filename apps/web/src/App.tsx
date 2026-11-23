/**
 * VX-060 web app shell: OIDC PKCE login, role- and licence-aware navigation, generated API client.
 */
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import { createApi } from './api/client';
import type { Auth } from './auth/auth';
import { QueryClient, QueryClientProvider, buildRouter } from './router';

export interface AppProps {
  auth: Auth;
  history?: RouterHistory;
  fetch?: typeof fetch;
}

export function App({ auth, history, fetch: fetchImpl }: AppProps) {
  const [{ router, queryClient }] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // eslint-disable-next-line prefer-const -- assigned after the API is built, used by its 401 handler
    let r: ReturnType<typeof buildRouter>;
    const api = createApi({
      auth,
      fetch: fetchImpl,
      // Expired or revoked session: back to sign-in, then to the page the user was on.
      onUnauthenticated: () => void r.navigate({ to: '/login', search: { returnTo: r.state.location.href } }),
    });
    r = buildRouter({ auth, api, queryClient }, history);
    return { router: r, queryClient };
  });

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
