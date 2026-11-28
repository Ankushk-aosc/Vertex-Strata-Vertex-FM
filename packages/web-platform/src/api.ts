/**
 * Typed client for the shared API. Request and response types come only from `paths`, which is generated from
 * docs/07-api/OPENAPI.yaml (packages/contracts) — there are no hand-written request types here.
 * The API is on its own origin (API_BASE_URL), so calls are cross-origin and rely on the API's CORS allow-list
 * (STRATA_APP_URL, FM_APP_URL). Authentication is a bearer token, never a cookie, so no credentials mode is needed.
 */
import type { paths } from '@vertex/contracts';
import createClient from 'openapi-fetch';
import type { Auth } from './auth';

export type Api = ReturnType<typeof createApi>;

export type MfaCode = 'MFA_REQUIRED' | 'STEP_UP_MFA_REQUIRED';
const MFA_CODES: ReadonlySet<string> = new Set<MfaCode>(['MFA_REQUIRED', 'STEP_UP_MFA_REQUIRED']);

export interface ApiOptions {
  auth: Auth;
  /** Called on 401: the session expired or was revoked. */
  onUnauthenticated: () => void;
  /** Called on 403 MFA_REQUIRED / STEP_UP_MFA_REQUIRED (P0-05): the user must set up or repeat two-step verification. */
  onMfaRequired?: (code: MfaCode) => void;
  baseUrl: string;
  fetch?: typeof fetch;
}

export function createApi({ auth, onUnauthenticated, onMfaRequired, baseUrl, fetch: fetchImpl }: ApiOptions) {
  const client = createClient<paths>({ baseUrl, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  client.use({
    async onRequest({ request }) {
      const s = await auth.session();
      if (s && !s.expired) request.headers.set('Authorization', `Bearer ${s.accessToken}`);
      return request;
    },
    async onResponse({ response }) {
      if (response.status === 401) onUnauthenticated();
      if (response.status === 403 && onMfaRequired) {
        const code = ((await response.clone().json().catch(() => undefined)) as { code?: string } | undefined)?.code;
        if (code && MFA_CODES.has(code)) onMfaRequired(code as MfaCode);
      }
      return response;
    },
  });
  return client;
}
