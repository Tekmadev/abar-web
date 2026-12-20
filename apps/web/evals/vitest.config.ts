import { defineConfig } from 'vitest/config';

import tests from '../vitest.config.ts';

/** The checks that ask Claude and cost money. `pnpm test` never runs them: they end in `.eval.ts`. */
export default defineConfig({
  // Not merged with the tests' settings: a merge keeps their `include` too, and runs them all.
  resolve: tests.resolve,
  test: {
    environment: 'node',
    include: ['evals/**/*.eval.ts'],
    testTimeout: 25 * 60_000,
  },
});
