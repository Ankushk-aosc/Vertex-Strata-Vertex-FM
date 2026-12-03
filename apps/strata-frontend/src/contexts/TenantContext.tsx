import React, { createContext, useContext, useEffect, useState } from 'react';
import { type Tenant } from '../types/common';
import { apiGet } from '../services/api/vertexApi';

interface TenantContextType {
  tenant: Tenant;
  setTenant: (tenant: Tenant) => void;
}

const SYMBOLS: Record<string, string> = { AUD: '$', NZD: '$', USD: '$', GBP: '£', EUR: '€' };

/** Neutral display defaults until GET /me answers (no invented organisation name). */
const DEFAULT_TENANT: Tenant = { id: '', name: '', brandColor: '#00B5A4', currencySymbol: '$', dateFormat: 'DD/MM/YYYY', timeZone: 'Australia/Brisbane' };

const TenantContext = createContext<TenantContextType | undefined>(undefined);

/** The signed-in user's current organisation, from GET /me (DEMO-01; replaces the mock tenant). */
export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenant, setTenant] = useState<Tenant>(DEFAULT_TENANT);

  useEffect(() => {
    let active = true;
    apiGet<{ tenant?: { id?: string; name?: string; currency?: string } }>('/me')
      .then((me) => {
        if (!active || !me.tenant?.id) return;
        const currency = (me.tenant.currency ?? 'AUD').trim();
        setTenant((t) => ({ ...t, id: me.tenant!.id!, name: me.tenant!.name ?? '', currencySymbol: SYMBOLS[currency] ?? currency }));
      })
      .catch(() => undefined); // signed out or offline: keep the neutral defaults
    return () => {
      active = false;
    };
  }, []);

  // Apply tenant brand token to CSS root variable
  useEffect(() => {
    document.documentElement.style.setProperty('--brand', tenant.brandColor);
  }, [tenant.brandColor]);

  return <TenantContext.Provider value={{ tenant, setTenant }}>{children}</TenantContext.Provider>;
};

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) throw new Error('useTenant must be used within TenantProvider');
  return context;
};
