import vertex from '@vertex/eslint-config';

export default [
  {
    // tmp/ is the repo-local scratch folder (git-ignored); it holds no product code.
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'docs/**', 'tmp/**', '**/*.config.*s', '**/vite-env.d.ts'],
  },
  ...vertex,
];
