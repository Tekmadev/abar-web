import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: fileURLToPath(new URL('./', import.meta.url)) },
      // `server-only` throws outside a React Server Components build; tests run in plain Node.
      {
        find: 'server-only',
        replacement: fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**', 'e2e/**'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['components/**/*.{ts,tsx}', 'lib/**/*.{ts,tsx}', 'proxy.ts'],
      // fonts.ts only calls next/font, which runs at build time; env/*.ts only read process.env.
      exclude: ['**/*.test.{ts,tsx}', 'lib/fonts.ts', 'lib/env/public.ts', 'lib/env/server.ts'],
      reporter: ['text-summary', 'lcov'],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
