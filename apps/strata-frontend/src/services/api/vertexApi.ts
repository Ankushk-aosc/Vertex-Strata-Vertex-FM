import { forgetSession, getAccessToken, MFA_CODES } from '../auth/oidc';

/**
 * Runtime API client for Vertex Strata backend endpoints (VX-070).
 * Reads `window.__VERTEX_CONFIG__.apiBaseUrl` from `/config.js`.
 */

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

export interface ApiSchemeItem {
  id: string;
  name: string;
  registrationNo: string;
}

export interface ApiDashboardData {
  asAt: string;
  currency: string;
  kpis: {
    arrearsTotalCents: number;
    arrearsBuckets: {
      days1to30: number;
      days31to60: number;
      days61to90: number;
      days91plus: number;
    };
    paidInFullPct: number;
    paidLots: number;
    totalLots: number;
    trustCashCents: number;
    pendingInvoicesCount: number;
    pendingInvoicesCents: number;
    unreconciledBankCount: number;
    totalOwners: number;
    totalSchemes: number;
  };
  topSchemesByArrears: Array<{
    schemeId: string;
    name: string;
    registrationNo: string;
    arrearsCents: number;
  }>;
  /** FE-06: every scheme in reach; health is by the share of lots with an overdue charge. */
  schemes: Array<{
    schemeId: string;
    name: string;
    registrationNo: string;
    suburb: string | null;
    totalLots: number;
    occupiedLots: number;
    lotsInArrears: number;
    outstandingCents: number;
    arrearsCents: number;
    health: 'healthy' | 'attention' | 'critical';
  }>;
  health: { healthy: number; attention: number; critical: number };
  /** Last 24 months, oldest first: charges due in the month and receipts that stand. */
  monthly: Array<{ month: string; chargedCents: number; collectedCents: number }>;
}

export interface ApiAgedDebtorRow {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  ownerName: string;
  chargeGroup: 'Levy' | 'Sundry';
  debtorLevel: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days91plus: number;
  totalCents: number;
}

export interface ApiAgedDebtorsReport {
  schemeId: string;
  schemeName: string;
  registrationNo: string;
  asAt: string;
  currency: string;
  excludeUnpresented: boolean;
  note: string;
  levyRows: ApiAgedDebtorRow[];
  levyTotal?: { totalCents: number };
  sundryRows: ApiAgedDebtorRow[];
  sundryTotal?: { totalCents: number };
  grandTotal: {
    days1to30: number;
    days31to60: number;
    days61to90: number;
    days91plus: number;
    totalCents: number;
  };
}

/** window.__VERTEX_CONFIG__ (public/config.js) with local-development defaults. */
export function getVertexConfig(): VertexRuntimeConfig {
  const cfg = (typeof window !== 'undefined' ? window.__VERTEX_CONFIG__ : undefined) || {};
  return {
    apiBaseUrl: cfg.apiBaseUrl || 'http://localhost:3000/api/v1',
    authBaseUrl: cfg.authBaseUrl || 'http://localhost:8080',
    oidcRealm: cfg.oidcRealm || 'vertex',
    oidcClientId: cfg.oidcClientId || 'vertex-strata',
    strataAppUrl: cfg.strataAppUrl || 'http://localhost:5173',
    fmAppUrl: cfg.fmAppUrl || 'http://localhost:5174',
  };
}

export function getApiBaseUrl(): string {
  return getVertexConfig().apiBaseUrl;
}

/** An API error response (application/problem+json; docs/07-api/ERROR_MODEL.md). */
export interface ProblemBody {
  detail?: string;
  title?: string;
  code?: string;
  errors?: Array<{ path?: string; code?: string; message: string }>;
}

export class ApiProblemError extends Error {
  constructor(
    readonly status: number,
    readonly body: ProblemBody = {}
  ) {
    super(body.detail || body.title || `API request failed (${status})`);
    this.name = 'ApiProblemError';
  }
}

/** A message for the screen: the API's own detail, or why the API could not be reached. */
export function apiErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiProblemError) {
    if (e.status === 403) return 'You do not have permission to view this.';
    if (e.status === 404) return 'Not found, or outside your access.';
    return e.body.detail || e.body.title || fallback;
  }
  if (e instanceof DOMException && e.name === 'AbortError') return 'The Vertex API took too long to answer. Try again.';
  return 'The Vertex API could not be reached. Check your connection and try again.';
}

/** The session expired or was revoked: forget it and go to the sign-in page, then come back here. */
async function onUnauthenticated(): Promise<void> {
  await forgetSession();
  if (window.location.pathname.startsWith('/login')) return;
  const back = window.location.pathname + window.location.search;
  window.location.assign(`/login?redirect=${encodeURIComponent(back)}`);
}

/** The API wants two-step verification: show the /mfa page, then come back here. */
function onMfaRequired(code: string): void {
  if (window.location.pathname.startsWith('/mfa')) return;
  const back = window.location.pathname + window.location.search;
  const reason = code === 'STEP_UP_MFA_REQUIRED' ? 'step-up' : 'required';
  window.location.assign(`/mfa?reason=${reason}&returnTo=${encodeURIComponent(back)}`);
}

export async function apiGet<T>(path: string, params?: Record<string, string | boolean | undefined>): Promise<T> {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const url = new URL(`${base}${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') {
        url.searchParams.set(k, String(v));
      }
    });
  }

  // Reports on a large scheme can take a while; give up after 30 s rather than hang.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = await getAccessToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(url.toString(), { method: 'GET', headers, signal: controller.signal });
    if (!res.ok) {
      const body: { detail?: string; title?: string; code?: string } = await res.json().catch(() => ({ detail: res.statusText }));
      if (res.status === 401) await onUnauthenticated();
      if (res.status === 403 && body.code && MFA_CODES.has(body.code)) onMfaRequired(body.code);
      throw new ApiProblemError(res.status, body);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POST/PATCH/PUT/DELETE with a JSON body (FE-04). `idempotencyKey` is sent as Idempotency-Key: the API replays the
 * first answer for a repeat with the same key, so re-sending after a lost answer never posts twice.
 */
export async function apiSend<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: { idempotencyKey?: string } = {}): Promise<T> {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    const token = await getAccessToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    if (!res.ok) {
      const problem: ProblemBody = await res.json().catch(() => ({ detail: res.statusText }));
      if (res.status === 401) await onUnauthenticated();
      if (res.status === 403 && problem.code && MFA_CODES.has(problem.code)) onMfaRequired(problem.code);
      throw new ApiProblemError(res.status, problem);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** True when the request may have reached the API but its answer was lost: retry with the same Idempotency-Key. */
export function answerLost(e: unknown): boolean {
  return !(e instanceof ApiProblemError) || e.status >= 500;
}

/** A message for a failed write: the API's reason and any field errors, or what to do when the answer was lost. */
export function apiWriteErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiProblemError) {
    if (e.status === 403 && !(e.body.code && MFA_CODES.has(e.body.code))) return 'You do not have permission to do this.';
    if (e.status === 404) return 'Not found, or outside your access.';
    const fields = (e.body.errors ?? []).map((x) => x.message).filter(Boolean);
    const main = e.body.detail || e.body.title || fallback;
    return fields.length ? `${main}: ${fields.join('; ')}` : main;
  }
  return 'No answer from the Vertex API. Try again: the same request is sent, so nothing is recorded twice.';
}

/** GET /me: the signed-in user, tenant and roles. */
export async function fetchMe(): Promise<{
  user?: { id?: string; name?: string; email?: string };
  tenant?: { id?: string; name?: string };
  roles?: Array<{ role?: string }>;
}> {
  return apiGet('/me');
}

export async function fetchSchemes(): Promise<ApiSchemeItem[]> {
  const res = await apiGet<{ data?: ApiSchemeItem[] } | ApiSchemeItem[]>('/strata/schemes');
  if (Array.isArray(res)) return res;
  return res.data ?? [];
}

export async function fetchStrataDashboard(schemeId?: string): Promise<ApiDashboardData> {
  return apiGet<ApiDashboardData>('/strata/dashboard', schemeId ? { schemeId } : undefined);
}

export async function fetchAgedDebtorsReport(
  schemeId: string,
  excludeUnpresented: boolean
): Promise<ApiAgedDebtorsReport> {
  return apiGet<ApiAgedDebtorsReport>('/strata/reports/aged-debtors', {
    schemeId,
    excludeUnpresented,
    format: 'json',
  });
}
