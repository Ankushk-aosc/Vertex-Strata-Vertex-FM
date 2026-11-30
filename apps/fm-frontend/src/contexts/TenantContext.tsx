import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { type Tenant } from '../types/common';
import { type Property } from '../types/fm';
import { mockTenant, mockProperties } from '../lib/mockData';

export interface TenantMetrics {
  buildingsCount: string;
  buildingsChange: string;
  buildingsSub: string;
  assetsCount: string;
  assetsChange: string;
  assetsSub: string;
  openWOs: string;
  openWOsChange: string;
  openWOsSub: string;
  spend: string;
  spendChange: string;
  spendSub: string;
  featuredOccupancy: string;
}

export const TENANT_CATALOG: (Tenant & { propertyIds: string[]; metrics: TenantMetrics })[] = [
  {
    ...mockTenant,
    id: 'ten-01',
    name: 'Pacific FM Group',
    brandColor: '#00B5A4',
    propertyIds: ['prop-01', 'prop-02'],
    metrics: {
      buildingsCount: '12',
      buildingsChange: '↑ 5%',
      buildingsSub: '98% occupancy across Pacific sites',
      assetsCount: '1,250',
      assetsChange: '↑ 8%',
      assetsSub: '94.2% operational uptime',
      openWOs: '48',
      openWOsChange: '↓ 12%',
      openWOsSub: '4 P1 emergencies active',
      spend: '$245K',
      spendChange: '↑ 3%',
      spendSub: '91% budget utilization',
      featuredOccupancy: '98%',
    },
  },
  {
    ...mockTenant,
    id: 'ten-02',
    name: 'Harbour Commercial FM',
    brandColor: '#0D4775',
    propertyIds: ['prop-03', 'prop-04'],
    metrics: {
      buildingsCount: '8',
      buildingsChange: '↑ 2%',
      buildingsSub: '94% commercial lease occupancy',
      assetsCount: '860',
      assetsChange: '↑ 4%',
      assetsSub: '96.8% operational uptime',
      openWOs: '23',
      openWOsChange: '↓ 18%',
      openWOsSub: '1 P1 emergency active',
      spend: '$168K',
      spendChange: '↓ 6%',
      spendSub: '78% budget utilization',
      featuredOccupancy: '94%',
    },
  },
];

interface TenantContextType {
  tenant: Tenant;
  setTenant: (tenant: Tenant) => void;
  switchTenant: (tenantId: string) => void;
  tenants: typeof TENANT_CATALOG;
  tenantMetrics: TenantMetrics;
  activeProperty: Property | null;
  setActiveProperty: (property: Property | null) => void;
  properties: Property[];
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenantId, setTenantId] = useState<string>('ten-01');

  const activeEntry = useMemo(
    () => TENANT_CATALOG.find((t) => t.id === tenantId) || TENANT_CATALOG[0],
    [tenantId]
  );

  const scopedProperties = useMemo(
    () => mockProperties.filter((p) => activeEntry.propertyIds.includes(p.id)),
    [activeEntry]
  );

  const [activeProperty, setActiveProperty] = useState<Property | null>(scopedProperties[0] || null);

  useEffect(() => {
    setActiveProperty(scopedProperties[0] || null);
  }, [scopedProperties]);

  useEffect(() => {
    document.documentElement.style.setProperty('--brand', activeEntry.brandColor);
  }, [activeEntry.brandColor]);

  const switchTenant = (id: string) => {
    setTenantId(id);
  };

  const setTenant = (t: Tenant) => {
    const found = TENANT_CATALOG.find((item) => item.id === t.id || item.name === t.name);
    if (found) setTenantId(found.id);
  };

  return (
    <TenantContext.Provider
      value={{
        tenant: activeEntry,
        setTenant,
        switchTenant,
        tenants: TENANT_CATALOG,
        tenantMetrics: activeEntry.metrics,
        activeProperty,
        setActiveProperty,
        properties: scopedProperties,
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
