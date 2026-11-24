import { defineConfig } from 'vitest/config';

// Database tests: need a migrated Postgres (docker compose up -d && pnpm db:migrate).
// Kept apart from `pnpm test` so unit tests never need infrastructure.
export default defineConfig({
  test: {
    include: ['test/db/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
