/**
 * @vertex/contracts — shared API contract types.
 *
 * `paths` and `components` are GENERATED from docs/07-api/OPENAPI.yaml (`pnpm --filter @vertex/contracts gen`).
 * HealthResponse stays hand-written: the health/readiness endpoints (VX-001/VX-002) are not in OPENAPI.yaml.
 */
import type { components } from './openapi.generated.js';

export type { components, operations, paths } from './openapi.generated.js';

export type Schemas = components['schemas'];
export type Me = Schemas['Me'];
export type TenantSummary = Schemas['TenantSummary'];
export type Problem = Schemas['Problem'];

export type HealthStatus = 'ok' | 'degraded';

export interface HealthResponse {
  status: HealthStatus;
  service: string;
  version: string;
  time: string;
}
