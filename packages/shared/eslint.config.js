import { createBaseConfig } from '@abar/config/eslint/base';
import { defineConfig } from 'eslint/config';

export default defineConfig(createBaseConfig({ tsconfigRootDir: import.meta.dirname }), {
  // The package must run unchanged in Node, the browser, React Native and Deno:
  // no Node, DOM or React Native APIs in library code.
  files: ['src/**/*.ts'],
  ignores: ['src/**/*.test.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          { group: ['node:*', 'fs', 'path', 'os'], message: 'No Node APIs in shared code.' },
          {
            group: ['react', 'react-dom', 'react-native', 'react-native/*'],
            message: 'No UI frameworks in shared code.',
          },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      { name: 'process', message: 'No Node globals in shared code.' },
      { name: 'Buffer', message: 'No Node globals in shared code.' },
      { name: 'window', message: 'No DOM in shared code.' },
      { name: 'document', message: 'No DOM in shared code.' },
      { name: 'localStorage', message: 'No DOM in shared code.' },
    ],
  },
});
