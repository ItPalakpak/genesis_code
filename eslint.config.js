import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'prototype/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.browser },
    rules: { eqeqeq: ['error', 'smart'], 'no-var': 'error', 'prefer-const': 'error' },
  },
  { files: ['*.config.js'], languageOptions: { globals: globals.node } },
];
