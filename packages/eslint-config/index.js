// Shared ESLint flat config for the Vertex monorepo.
// Module-boundary rules (strata/* and fm/* must not import each other) are added with the first domain modules.
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false }],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: [
      'apps/vertex-strata/**/*.{js,ts,tsx}',
      'apps/vertex-fm/**/*.{js,ts,tsx}',
      'apps/strata-frontend/**/*.{js,ts,tsx}',
      'apps/fm-frontend/**/*.{js,ts,tsx}',
      'packages/shared-ui/**/*.{ts,tsx}',
      'packages/web-platform/**/*.{ts,tsx}',
    ],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // NestJS relies on runtime class references for dependency injection.
    files: ['apps/api/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
];
