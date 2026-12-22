/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { assertAuthReady, type AuthEnv, authProblems } from './auth';

const base: AuthEnv = {
  ABAR_GOOGLE_SIGN_IN: false,
  ABAR_AUTH_FORWARD_IP: false,
  SUPABASE_SECRET_KEY: undefined,
  VERCEL: false,
};

describe('diner sign-up settings', () => {
  it('need nothing while IP forwarding is off', () => {
    expect(authProblems(base)).toEqual([]);
    expect(authProblems({ ...base, ABAR_GOOGLE_SIGN_IN: true })).toEqual([]);
  });

  it('stop the build when IP forwarding has no secret key', () => {
    const half = { ...base, ABAR_AUTH_FORWARD_IP: true };
    expect(authProblems(half)).toHaveLength(1);
    expect(() => {
      assertAuthReady(half);
    }).toThrow(/ABAR_AUTH_FORWARD_IP/);
    expect(() => {
      assertAuthReady({ ...half, SUPABASE_SECRET_KEY: 'sb_secret_test' });
    }).not.toThrow();
  });

  it('stop the build when the check against robots is half set up', () => {
    const keys = {
      ...base,
      SUPABASE_SECRET_KEY: 'sb_secret_test',
      TURNSTILE_SECRET_KEY: 'test-secret',
    };
    expect(authProblems(keys, 'test-site')).toEqual([]);
    expect(authProblems(keys)).toEqual([expect.stringMatching(/go together/)]);
    expect(authProblems(base, 'test-site')).toEqual([expect.stringMatching(/go together/)]);
    expect(authProblems({ ...keys, SUPABASE_SECRET_KEY: undefined }, 'test-site')).toEqual([
      expect.stringMatching(/SUPABASE_SECRET_KEY/),
    ]);
  });
});
