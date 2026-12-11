import { createNextConfig } from '@abar/config/eslint/next';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  createNextConfig({
    tsconfigRootDir: import.meta.dirname,
    ignores: ['.next/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  }),
  {
    // Server secrets must never reach the browser: only lib/env/server.ts may read them,
    // and it is guarded by the `server-only` package.
    files: ['**/*.{ts,tsx}'],
    ignores: ['lib/env/**', '**/*.test.{ts,tsx}', 'e2e/**', '*.config.ts', 'instrumentation*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'Read environment variables through lib/env (validated with Zod).',
        },
      ],
    },
  },
);
