import { apiGet, apiPost } from './apiClient';

/** A tenant the signed-in user belongs to (GET /me `tenant` / `tenants`). */
export interface MeTenant {
  id: string;
  name: string;
  slug?: string;
  products?: string[];
  /** ISO 4217 code all the tenant's money is in. */
  currency?: string;
}

export interface MeRole {
  role: string;
  scopeType?: string;
  scopeId?: string | null;
}

/** GET /me (apps/api/src/auth/me.controller.ts). */
export interface Me {
  user: { id: string; email: string; name: string } | null;
  tenant: MeTenant | null;
  membershipId: string | null;
  roles: MeRole[];
  permissions: string[];
  tenants: MeTenant[];
}

function normalise(raw: Partial<Me> | null | undefined): Me {
  return {
    user: raw?.user ?? null,
    tenant: raw?.tenant ?? null,
    membershipId: raw?.membershipId ?? null,
    roles: Array.isArray(raw?.roles) ? raw!.roles : [],
    permissions: Array.isArray(raw?.permissions) ? raw!.permissions.filter((p): p is string => typeof p === 'string') : [],
    tenants: Array.isArray(raw?.tenants) ? raw!.tenants : [],
  };
}

let pending: Promise<Me> | null = null;

/** One GET /me per page load, shared by the auth and tenant contexts. A failure is not cached. */
export function fetchMe(): Promise<Me> {
  if (!pending) {
    pending = apiGet<Partial<Me>>('/me')
      .then(normalise)
      .catch((e) => {
        pending = null;
        throw e;
      });
  }
  return pending;
}

export function resetMe(): void {
  pending = null;
}

/**
 * POST /me/tenant-switch. The API answers `{ next: 'refresh_token' }`: the active tenant is in the token, so the caller
 * must sign in again (Keycloak's own session makes that a redirect, not a password prompt).
 */
export function switchActiveTenant(tenantId: string): Promise<{ activeTenantId: string; next: string }> {
  return apiPost('/me/tenant-switch', { tenantId });
}

/** "AUD" -> "$", "EUR" -> "€"; the code itself when the browser cannot say. */
export function currencySymbol(code: string | undefined): string {
  if (!code) return '';
  try {
    const part = new Intl.NumberFormat('en-AU', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value ?? code;
  } catch {
    return code;
  }
}
