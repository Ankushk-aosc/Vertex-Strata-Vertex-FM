/**
 * External third-party integrations (IoT, BMS, Keycloak SSO, Payment Gateways)
 */
export interface IntegrationConfig {
  name: string;
  enabled: boolean;
  endpoint?: string;
}

export const activeIntegrations: Record<string, IntegrationConfig> = {
  keycloak: { name: 'Keycloak SSO / OIDC', enabled: false },
  bms: { name: 'BMS Tridium Niagara Telemetry', enabled: false },
  stripe: { name: 'Tenant Billing & Payment', enabled: false },
};
