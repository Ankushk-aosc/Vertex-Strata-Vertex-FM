import { resolve } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC keeps decorator metadata, which NestJS dependency injection needs at test time.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  // Tests use domain-kit's TypeScript source, so they never run against a stale dist/ build.
  resolve: { alias: { '@vertex/domain-kit': resolve(__dirname, '../../packages/domain-kit/src/index.ts') } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
