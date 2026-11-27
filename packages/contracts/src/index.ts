/**
 * @vertex/contracts — shared API contract types.
 *
 * `paths` and `components` are GENERATED from docs/07-api/OPENAPI.yaml (`pnpm --filter @vertex/contracts gen`).
 */
import type { components } from './openapi.generated.js';

export type { components, operations, paths } from './openapi.generated.js';

export type Schemas = components['schemas'];
export type Me = Schemas['Me'];
export type TenantSummary = Schemas['TenantSummary'];
export type Problem = Schemas['Problem'];

/** GET /health (VX-001). Readiness (GET /readyz) is outside /api/v1 and not part of this contract. */
export type HealthResponse = Schemas['HealthResponse'];
export type HealthStatus = HealthResponse['status'];
