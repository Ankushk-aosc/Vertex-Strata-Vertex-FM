import React, { createContext, useContext, useState, useEffect } from 'react';
import { Tenant } from '../types/common';
import { Property } from '../types/fm';
import { mockTenant, mockProperties } from '../lib/mockData';

interface TenantContextType {
  tenant: Tenant;
  setTenant: (tenant: Tenant) => void;
  activeProperty: Property | null;
  setActiveProperty: (property: Property | null) => void;
  properties: Property[];
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenant, setTenant] = useState<Tenant>(mockTenant);
  const [activeProperty, setActiveProperty] = useState<Property | null>(mockProperties[0] || null);

  // Apply tenant brand token to CSS root variable
  useEffect(() => {
    document.documentElement.style.setProperty('--brand', tenant.brandColor);
  }, [tenant.brandColor]);

  return (
    <TenantContext.Provider
      value={{
        tenant,
        setTenant,
        activeProperty,
        setActiveProperty,
        properties: mockProperties,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) throw new Error('useTenant must be used within TenantProvider');
  return context;
};
