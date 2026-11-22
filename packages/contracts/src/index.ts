/**
 * @vertex/contracts — shared API contract types.
 *
 * Hand-written placeholder until type generation from docs/07-api/OPENAPI.yaml is wired up (openapi-typescript).
 * Only the health contract exists in VX-001.
 */

export type HealthStatus = 'ok' | 'degraded';

export interface HealthResponse {
  status: HealthStatus;
  service: string;
  version: string;
  time: string;
}
