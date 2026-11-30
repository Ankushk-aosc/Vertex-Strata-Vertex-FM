import { resolve } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Database tests: need a migrated Postgres (docker compose up -d && pnpm db:migrate).
// Kept apart from `pnpm test` so unit tests never need infrastructure.
// SWC keeps decorator metadata for the NestJS test apps.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  // Tests use domain-kit's TypeScript source, so they never run against a stale dist/ build.
  resolve: { alias: { '@vertex/domain-kit': resolve(__dirname, '../../packages/domain-kit/src/index.ts') } },
  test: {
    include: ['test/db/**/*.test.ts'],
    // Suite-wide env (rate limit for the shared in-process client address); see the file.
    setupFiles: ['test/support/db-env.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
