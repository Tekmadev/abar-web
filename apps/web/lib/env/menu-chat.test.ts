import { describe, expect, it } from 'vitest';

import { assertMenuChatReady, menuChatProblems } from './menu-chat';

const SECRET = 'fake-cron-secret-'.padEnd(40, 'x');
const env = {
  ABAR_MENU_CHAT: true,
  CRON_SECRET: undefined,
  SUPABASE_SECRET_KEY: undefined,
  VERCEL: true,
};

describe('menu chat settings', () => {
  it('need the secret key and the daily job on Vercel', () => {
    expect(menuChatProblems(env)).toHaveLength(2);
    expect(() => {
      assertMenuChatReady({ ...env, CRON_SECRET: SECRET });
    }).toThrow(/SUPABASE_SECRET_KEY/);
    expect(() => {
      assertMenuChatReady({ ...env, SUPABASE_SECRET_KEY: 'sb_secret_for_tests' });
    }).toThrow(/CRON_SECRET/);
  });

  it('are fine with both, off, or away from Vercel', () => {
    for (const ready of [
      { ...env, CRON_SECRET: SECRET, SUPABASE_SECRET_KEY: 'sb_secret_for_tests' },
      { ...env, ABAR_MENU_CHAT: false },
      { ...env, VERCEL: false },
    ]) {
      expect(() => {
        assertMenuChatReady(ready);
      }).not.toThrow();
    }
  });
});
