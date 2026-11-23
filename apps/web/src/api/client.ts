/**
 * Typed API client. Request and response types come only from `paths`, which is generated from
 * docs/07-api/OPENAPI.yaml (packages/contracts) — there are no hand-written request types here.
 */
import type { paths } from '@vertex/contracts';
import createClient from 'openapi-fetch';
import type { Auth } from '../auth/auth';

export type Api = ReturnType<typeof createApi>;

export interface ApiOptions {
  auth: Auth;
  /** Called on 401: the session expired or was revoked. */
  onUnauthenticated: () => void;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export function createApi({ auth, onUnauthenticated, baseUrl = new URL('/api/v1', window.location.origin).href, fetch: fetchImpl }: ApiOptions) {
  const client = createClient<paths>({ baseUrl, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  client.use({
    async onRequest({ request }) {
      const s = await auth.session();
      if (s && !s.expired) request.headers.set('Authorization', `Bearer ${s.accessToken}`);
      return request;
    },
    onResponse({ response }) {
      if (response.status === 401) onUnauthenticated();
      return response;
    },
  });
  return client;
}
