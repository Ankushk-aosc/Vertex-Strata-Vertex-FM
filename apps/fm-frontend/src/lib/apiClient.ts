import { forgetSession, getAccessToken, MFA_CODES } from './oidc';

export interface VertexRuntimeConfig {
  apiBaseUrl: string;
  authBaseUrl: string;
  oidcRealm: string;
  oidcClientId: string;
  strataAppUrl: string;
  fmAppUrl: string;
}

declare global {
  interface Window {
    __VERTEX_CONFIG__?: Partial<VertexRuntimeConfig>;
  }
}

export function getVertexConfig(): VertexRuntimeConfig {
  const cfg = (typeof window !== 'undefined' ? window.__VERTEX_CONFIG__ : undefined) || {};
  return {
    apiBaseUrl: cfg.apiBaseUrl || 'http://localhost:3000/api/v1',
    authBaseUrl: cfg.authBaseUrl || 'http://localhost:8080',
    oidcRealm: cfg.oidcRealm || 'vertex',
    oidcClientId: cfg.oidcClientId || 'vertex-fm',
    strataAppUrl: cfg.strataAppUrl || 'http://localhost:5173',
    fmAppUrl: cfg.fmAppUrl || 'http://localhost:5174',
  };
}

export class ApiProblemError extends Error {
  status: number;
  detail?: string;
  title?: string;
  code?: string;

  constructor(status: number, body?: { detail?: string; title?: string; code?: string }) {
    super(body?.detail || body?.title || `API request failed (${status})`);
    this.name = 'ApiProblemError';
    this.status = status;
    this.detail = body?.detail;
    this.title = body?.title;
    this.code = body?.code;
  }
}

/** JSON headers plus the signed-in user's bearer token (the API authenticates by bearer token only). */
async function buildHeaders(withBody: boolean): Promise<HeadersInit> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (withBody) headers['Content-Type'] = 'application/json';
  const token = await getAccessToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const base = getVertexConfig().apiBaseUrl.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${base}${cleanPath}`);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== '') {
        url.searchParams.set(k, String(v));
      }
    });
  }
  return url.toString();
}

async function send<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: await buildHeaders(body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let errBody: { detail?: string; title?: string; code?: string };
    try {
      errBody = await res.json();
    } catch {
      errBody = { detail: res.statusText };
    }
    if (res.status === 401) await onUnauthenticated();
    if (res.status === 403 && errBody.code && MFA_CODES.has(errBody.code)) onMfaRequired(errBody.code);
    throw new ApiProblemError(res.status, errBody);
  }
  return (await res.json()) as T;
}

/** The session expired or was revoked: forget it and go to the sign-in page, then come back here. */
async function onUnauthenticated(): Promise<void> {
  await forgetSession();
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/login')) return;
  const back = window.location.pathname + window.location.search;
  window.location.assign(`/login?redirect=${encodeURIComponent(back)}`);
}

/** The API wants two-step verification: show the /mfa page, then come back here. */
function onMfaRequired(code: string): void {
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/mfa')) return;
  const back = window.location.pathname + window.location.search;
  const reason = code === 'STEP_UP_MFA_REQUIRED' ? 'step-up' : 'required';
  window.location.assign(`/mfa?reason=${reason}&returnTo=${encodeURIComponent(back)}`);
}

export function apiGet<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T> {
  return send<T>('GET', buildUrl(path, query));
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return send<T>('POST', buildUrl(path), body);
}
