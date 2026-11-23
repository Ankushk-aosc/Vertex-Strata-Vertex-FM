import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@vertex/contracts';
import { Public } from '../auth/public.decorator';

export const SERVICE_VERSION = process.env.npm_package_version ?? '0.0.0';

export function healthBody(): HealthResponse {
  return { status: 'ok', service: 'vertex-api', version: SERVICE_VERSION, time: new Date().toISOString() };
}

/**
 * Liveness endpoint (GET /api/v1/health) used by the web shell.
 * Readiness (Postgres, Redis) is GET /readyz; see core/readiness.ts.
 */
@Public()
@Controller('health')
export class HealthController {
  @Get()
  get(): HealthResponse {
    return healthBody();
  }
}
