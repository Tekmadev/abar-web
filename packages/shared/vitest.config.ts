import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/index.ts', 'src/**/fixtures/**'],
      reporter: ['text-summary', 'lcov'],
      thresholds: {
        lines: 95,
        branches: 95,
        functions: 95,
        statements: 95,
        // The theme engine must stay at 100% branch coverage (build plan section 8).
        'src/theme/**': { branches: 100, lines: 100, functions: 100, statements: 100 },
      },
    },
  },
});
