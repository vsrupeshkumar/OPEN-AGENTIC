// ESLint flat config (eslint 10, with @eslint/js as a direct devDependency).
// Replaces the legacy .eslintrc.cjs (removed with the
// eslint 8 → 9 toolchain upgrade that cleared the audit advisories on the
// eslint/@typescript-eslint chain).
import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', '**/dist/**', 'cli/**', 'src/frontend/public/**', '**/*.cjs', 'coverage/**'],
  },
  eslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      ...tseslint.configs.recommended.rules,
      // tsc checks names, and knows the DOM's types; this rule does not.
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Pages served as they are, without a build.
    files: ['sites/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Command-line tools: printing is what they are for.
    files: ['scripts/**', 'benchmarks/**', 'examples/**'],
    rules: { 'no-console': 'off' },
  },
  {
    // An effect's return value is its cleanup. A concise arrow returns whatever
    // the expression returns, and browser APIs change: Chromium's scrollTo now
    // returns a Promise, which React then calls as cleanup and crashes on.
    files: ['src/frontend/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.name=/^use(Layout)?Effect$/] > ArrowFunctionExpression[expression=true][body.type!='ArrowFunctionExpression']",
          message: 'Give the effect a block body: whatever a concise arrow returns becomes the cleanup.',
        },
      ],
    },
  },
  {
    // Vitest globals (vitest.config.mts sets globals: true).
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        vi: 'readonly',
      },
    },
  },
];
