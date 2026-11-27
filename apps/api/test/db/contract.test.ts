/**
 * BACKEND_AUDIT C1, C2, C5 (plan step S12): the API's registered routes and docs/07-api/OPENAPI.yaml must match:
 * same paths and methods, each operation's x-permission equals the route's @Permission (`public` for @Public), and
 * each operation documents the route's success status, (for @Idempotent routes) the Idempotency-Key header, and the
 * top-level fields (and required set) of the body / query the route validates with ZodPipe.
 * Operations designed but not built carry `x-planned: true`. A failure lists exactly what to add or fix in the spec,
 * after which the client is regenerated with `pnpm --filter @vertex/contracts gen` (never hand-edited).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { listRoutes } from '../../src/auth/rbac/route-coverage';
import { createApp } from '../../src/bootstrap';
import { type Spec, diffContract } from '../../src/core/contract-check';
import { LogCapture } from '../support/log-capture';

let app: NestFastifyApplication;
const spec = parse(readFileSync(resolve(__dirname, '../../../../docs/07-api/OPENAPI.yaml'), 'utf8')) as Spec;

beforeAll(async () => {
  app = await createApp({ logDestination: new LogCapture() });
  await app.init();
});
afterAll(async () => app?.close());

describe('API contract (OPENAPI.yaml) matches the registered routes', () => {
  it('documents every route, builds every non-planned operation, and states each route’s permission', () => {
    const routes = listRoutes(app);
    // CONTRACT_REPORT=<file>: write the live routes as JSON (used to draft spec entries for new routes).
    if (process.env.CONTRACT_REPORT) writeFileSync(process.env.CONTRACT_REPORT, JSON.stringify(routes, null, 2));
    const diff = diffContract(routes, spec);
    expect(diff.undocumented, 'routes missing from OPENAPI.yaml').toEqual([]);
    expect(diff.unimplemented, 'OPENAPI.yaml operations with no route (mark designed-only ones x-planned: true)').toEqual([]);
    expect(diff.permissionMismatches, 'x-permission must equal the route’s @Permission (`public` for @Public)').toEqual([]);
    expect(diff.shapeMismatches, 'document the success status and its response body, the Idempotency-Key header (@Idempotent), and the validated body/query fields').toEqual([]);
  });
});
