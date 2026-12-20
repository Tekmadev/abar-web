import { describe, expect, it } from 'vitest';

import { assertMenuImportReady, menuImportProblems, readMenuImportEnv } from './menu-import';

const env = {
  ABAR_MENU_IMPORT: true,
  ANTHROPIC_API_KEY: undefined,
  CRON_SECRET: undefined,
  SUPABASE_SECRET_KEY: undefined,
  VERCEL: true,
};
const ready = {
  ...env,
  ANTHROPIC_API_KEY: 'sk-ant-for-tests',
  CRON_SECRET: 'fake-cron-secret-'.padEnd(40, 'x'),
  SUPABASE_SECRET_KEY: 'sb_secret_for_tests',
};

describe('menu import settings', () => {
  it('need both keys and the daily job on Vercel', () => {
    expect(menuImportProblems(env)).toHaveLength(3);
    for (const name of ['ANTHROPIC_API_KEY', 'CRON_SECRET', 'SUPABASE_SECRET_KEY'] as const) {
      expect(() => {
        assertMenuImportReady({ ...ready, [name]: undefined });
      }).toThrow(new RegExp(name));
    }
  });

  it('are fine with all of them, off, or away from Vercel', () => {
    for (const fine of [ready, { ...env, ABAR_MENU_IMPORT: false }, { ...env, VERCEL: false }]) {
      expect(() => {
        assertMenuImportReady(fine);
      }).not.toThrow();
    }
  });

  it('are off unless they are set', () => {
    expect(readMenuImportEnv()).toMatchObject({ ABAR_MENU_IMPORT: false });
  });
});
