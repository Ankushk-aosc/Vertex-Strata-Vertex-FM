import React, { type ReactNode } from 'react';
import { TenantProvider } from '../../contexts/TenantContext';
import { AuthProvider } from '../../contexts/AuthContext';
import { AIAssistantProvider } from '../../contexts/AIAssistantContext';

interface AppProvidersProps {
  children: ReactNode;
}

export const AppProviders: React.FC<AppProvidersProps> = ({ children }) => {
  return (
    <TenantProvider>
      <AuthProvider>
        <AIAssistantProvider>
          {children}
        </AIAssistantProvider>
      </AuthProvider>
    </TenantProvider>
  );
};
