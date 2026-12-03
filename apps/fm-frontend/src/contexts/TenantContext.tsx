import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { problemText } from '../lib/apiClient';
import { currencySymbol, fetchMe, resetMe, switchActiveTenant, type MeTenant } from '../lib/meApi';
import { getAccessToken, signIn } from '../lib/oidc';

/** The signed-in user's active tenant, from GET /me. */
export interface ActiveTenant {
  id: string;
  name: string;
  slug?: string;
  products: string[];
  /** ISO 4217 code, e.g. "AUD". Empty until /me answers. */
  currency: string;
  currencySymbol: string;
  hasFMLicense: boolean;
}

interface TenantContextType {
  /** The active tenant; id and name are empty strings until GET /me has answered. */
  tenant: ActiveTenant;
  /** Every tenant the user has an active membership in (GET /me `tenants`). */
  tenants: ActiveTenant[];
  /** POST /me/tenant-switch, then a fresh sign-in so the new token carries the tenant. */
  switchTenant: (tenantId: string) => void;
  loaded: boolean;
  error: string | null;
}

const EMPTY: ActiveTenant = { id: '', name: '', products: [], currency: '', currencySymbol: '', hasFMLicense: false };

function toActive(t: MeTenant): ActiveTenant {
  const products = Array.isArray(t.products) ? t.products : [];
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    products,
    currency: t.currency ?? '',
    currencySymbol: currencySymbol(t.currency),
    hasFMLicense: products.includes('fm'),
  };
}

interface Internal extends TenantContextType {
  ensureLoaded: () => void;
}

const TenantContext = createContext<Internal | undefined>(undefined);

/**
 * Loads GET /me the first time a signed-in screen asks for the tenant (the provider sits above the router and the
 * sign-in pages, which must not call the API).
 */
export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenant, setTenant] = useState<ActiveTenant>(EMPTY);
  const [tenants, setTenants] = useState<ActiveTenant[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const ensureLoaded = useCallback(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (!(await getAccessToken().catch(() => null))) {
        started.current = false;
        return;
      }
      try {
        const me = await fetchMe();
        setTenant(me.tenant ? toActive(me.tenant) : EMPTY);
        setTenants(me.tenants.map(toActive));
        setLoaded(true);
      } catch (e) {
        started.current = false;
        setError(problemText(e, 'Your organisation could not be loaded.'));
      }
    })();
  }, []);

  const switchTenant = useCallback(
    (tenantId: string) => {
      if (!tenantId || tenantId === tenant.id) return;
      switchActiveTenant(tenantId)
        .then(() => {
          resetMe();
          return signIn(window.location.pathname + window.location.search);
        })
        .catch((e) => setError(problemText(e, 'The organisation could not be switched.')));
    },
    [tenant.id],
  );

  const value = useMemo<Internal>(() => ({ tenant, tenants, switchTenant, loaded, error, ensureLoaded }), [tenant, tenants, switchTenant, loaded, error, ensureLoaded]);
  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
};

export const useTenant = (): TenantContextType => {
  const context = useContext(TenantContext);
  if (!context) throw new Error('useTenant must be used within TenantProvider');
  const { ensureLoaded } = context;
  useEffect(() => ensureLoaded(), [ensureLoaded]);
  return context;
};
