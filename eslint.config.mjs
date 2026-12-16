import js from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import nextPlugin from '@next/eslint-plugin-next';

const browserGlobals = {
  window: 'readonly', document: 'readonly', navigator: 'readonly',
  localStorage: 'readonly', sessionStorage: 'readonly', fetch: 'readonly',
  WebSocket: 'readonly', URL: 'readonly', FormData: 'readonly',
};

export default [
  {
    ignores: [
      '**/node_modules/**', '**/.next/**', '**/dist/**', '**/coverage/**',
      '**/src/generated/**', '**/*.d.ts', 'landingwebsite/tsconfig.tsbuildinfo',
      'apps/web/tsconfig.tsbuildinfo',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs['flat/recommended'],
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
      globals: {
        ...browserGlobals, console: 'readonly', process: 'readonly', Buffer: 'readonly',
        NodeJS: 'readonly', JSX: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint, react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y,
      '@next/next': nextPlugin,
    },
    settings: { react: { version: 'detect' } },
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      'react/react-in-jsx-scope': 'off', 'react/prop-types': 'off',
      ...reactHooks.configs.recommended.rules, ...jsxA11y.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      '@next/next/no-html-link-for-pages': 'off',
    },
  },
  {
    files: ['apps/api/**/*.ts', 'packages/shared/**/*.ts'],
    rules: { 'no-console': 'off', 'jsx-a11y/anchor-is-valid': 'off' },
  },
  {
    files: ['apps/web/server.js'],
    languageOptions: { globals: { __dirname: 'readonly', process: 'readonly', console: 'readonly', require: 'readonly' } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];
