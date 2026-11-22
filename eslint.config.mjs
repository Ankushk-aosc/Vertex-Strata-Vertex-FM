import vertex from '@vertex/eslint-config';

export default [
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'docs/**', '**/*.config.*s', '**/vite-env.d.ts'],
  },
  ...vertex,
];
