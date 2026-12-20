import { createNextConfig } from '@abar/config/eslint/next';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  createNextConfig({
    tsconfigRootDir: import.meta.dirname,
    ignores: ['.next/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  }),
  {
    // The brand kit's SVGs are served as they are (next/image would not optimise them), and a
    // plain server-rendered image keeps next/image's client code off diner pages (JS budget).
    // Menu photos and logos are stored as WebP at the sizes the page shows (MEDIA_SIZES in the
    // shared rules), so they need no resizing either.
    // The opening-soon page's pictures come in their sizes too (lib/launch/pictures.ts).
    files: ['components/brand/**/*.tsx', 'components/diner/**/*.tsx', 'components/launch/**/*.tsx'],
    rules: { '@next/next/no-img-element': 'off' },
  },
  {
    // Server secrets must never reach the browser: only lib/env/server.ts may read them,
    // and it is guarded by the `server-only` package. Tests and evals are no part of the site.
    files: ['**/*.{ts,tsx}'],
    ignores: [
      'lib/env/**',
      '**/*.{test,eval}.{ts,tsx}',
      'e2e/**',
      '*.config.ts',
      'instrumentation*.ts',
    ],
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
