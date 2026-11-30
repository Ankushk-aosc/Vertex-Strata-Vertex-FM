import React from 'react';
import { TenantProvider } from '../../contexts/TenantContext';
import { AuthProvider } from '../../contexts/AuthContext';
import { AIAssistantProvider } from '../../contexts/AIAssistantContext';

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <TenantProvider>
    <AuthProvider>
      <AIAssistantProvider>{children}</AIAssistantProvider>
    </AuthProvider>
  </TenantProvider>
);
