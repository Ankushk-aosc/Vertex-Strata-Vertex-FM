import { ApiProblemError, getApiBaseUrl, type ProblemBody } from './vertexApi';

/**
 * Public owner pay link (FIX-10; API: GET /pay/{token}, POST /pay/{token}/checkout, EV-050/SEC-18).
 * The signed token names one tenant and one lot, so no sign-in and no Authorization header: the API shows only that
 * lot's open charges and can only take payment for them.
 */

export interface PayLinkMoney {
  amountCents: number;
  currency: string;
}

export interface PayLinkCharge {
  id: string;
  description: string;
  dueDate: string;
  outstanding: PayLinkMoney;
}

export interface PayLinkView {
  scheme: string;
  lotNumber: string;
  crn: string | null;
  charges: PayLinkCharge[];
  total: PayLinkMoney;
}

export interface PayLinkCheckout {
  checkoutSessionId: string;
  url: string;
  amount: PayLinkMoney;
}

async function send<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    if (!res.ok) {
      const problem: ProblemBody = await res.json().catch(() => ({ detail: res.statusText }));
      throw new ApiProblemError(res.status, problem);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** The token goes in the path; it is URL-encoded so it can never change the route. */
const tokenPath = (token: string) => `/pay/${encodeURIComponent(token)}`;

export function fetchPayLink(token: string): Promise<PayLinkView> {
  return send<PayLinkView>('GET', tokenPath(token));
}

/** Starts the payment provider's checkout for the chosen charges (all open charges when none are chosen). */
export function startPayLinkCheckout(token: string, chargeIds?: string[]): Promise<PayLinkCheckout> {
  return send<PayLinkCheckout>('POST', `${tokenPath(token)}/checkout`, chargeIds?.length ? { chargeIds } : {});
}

/** A message for the owner: never a technical one, never a guess at a balance. */
export function payLinkErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiProblemError) {
    if (e.status === 404) return 'This payment link is invalid or has expired. Please contact your strata manager for a new levy notice.';
    if (e.status === 403) return 'This payment link can only pay its own lot’s charges.';
    if (e.status >= 500) return 'The payment service is not available right now. Nothing has been charged. Please try again later.';
    const fields = (e.body.errors ?? []).map((x) => x.message).filter(Boolean);
    const main = e.body.detail || e.body.title || fallback;
    return fields.length ? `${main}: ${fields.join('; ')}` : main;
  }
  if (e instanceof DOMException && e.name === 'AbortError') return 'The payment service took too long to answer. Please try again.';
  return 'The payment service could not be reached. Check your connection and try again.';
}
