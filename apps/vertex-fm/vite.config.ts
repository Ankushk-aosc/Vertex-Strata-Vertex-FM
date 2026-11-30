import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The app talks to the API on its own origin (API_BASE_URL via runtime config), so there is no dev proxy:
// local dev exercises the same cross-origin path, and the API's CORS allow-list, as a deployment does.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    setupFiles: ['./src/test-setup.ts'],
    // Rendering several jsdom screens in parallel can exceed 5 s on a loaded machine (see src/test-setup.ts).
    testTimeout: 15_000,
  },
});
