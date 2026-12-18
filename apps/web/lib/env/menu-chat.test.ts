import { describe, expect, it } from 'vitest';

import { assertMenuChatReady, menuChatProblems } from './menu-chat';

const env = { ABAR_MENU_CHAT: true, SUPABASE_SECRET_KEY: undefined, VERCEL: true };

describe('menu chat settings', () => {
  it('need the secret key on Vercel, where every guest would share one address', () => {
    expect(menuChatProblems(env)).toHaveLength(1);
    expect(() => {
      assertMenuChatReady(env);
    }).toThrow(/SUPABASE_SECRET_KEY/);
  });

  it('are fine with the key, off, or away from Vercel', () => {
    for (const ready of [
      { ...env, SUPABASE_SECRET_KEY: 'sb_secret_for_tests' },
      { ...env, ABAR_MENU_CHAT: false },
      { ...env, VERCEL: false },
    ]) {
      expect(() => {
        assertMenuChatReady(ready);
      }).not.toThrow();
    }
  });
});
