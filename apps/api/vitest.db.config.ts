import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Database tests: need a migrated Postgres (docker compose up -d && pnpm db:migrate).
// Kept apart from `pnpm test` so unit tests never need infrastructure.
// SWC keeps decorator metadata for the NestJS test apps.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/db/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
