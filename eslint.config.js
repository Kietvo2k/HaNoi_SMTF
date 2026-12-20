import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  { ignores: ['**/dist/**', '**/node_modules/**', 'data/**', '**/playwright-report/**', '**/test-results/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // packages/sim là TS thuần (spec mục 3.1): không DOM, React, Node hay mạng; không lấy giờ hệ thống hay số ngẫu nhiên ngoài RNG theo seed.
    files: ['packages/sim/src/**/*.ts'],
    ignores: ['packages/sim/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['node:*', 'react', 'react-dom', 'maplibre-gl', 'zustand'], message: 'packages/sim phải là TS thuần: không DOM, React, Node hay mạng.' }] }],
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'self', 'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'performance', 'setTimeout', 'setInterval', 'requestAnimationFrame'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Dùng RNG theo seed (engine/rng.ts).' }, { object: 'Date', property: 'now', message: 'Sim không đọc giờ hệ thống.' }],
    },
  },
]);
