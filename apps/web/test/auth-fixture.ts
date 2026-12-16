import type { MyReward } from '@tekmadev/abar-shared/schemas';

import type { Session } from '@/lib/auth/session';

/**
 * Fictional sessions for tests. The tokens are shaped like Supabase's JWTs but unsigned: the web
 * only reads their claims for display, and Supabase checks the real ones.
 */
export function fakeJwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.c2lnbmF0dXJl`;
}

export const DINER_ID = '0b5f8a4e-1c2d-4e3f-8a9b-0c1d2e3f4a5b';
/** A fictional number from the 555-01xx range kept for examples. */
export const DINER_PHONE = '+14165550123';

export function fakeSession(
  claims: Record<string, unknown> = {},
  expiresAt = Math.floor(Date.now() / 1000) + 3600,
): Session {
  return {
    accessToken: fakeJwt({
      sub: DINER_ID,
      phone: DINER_PHONE.slice(1),
      role: 'authenticated',
      ...claims,
    }),
    refreshToken: 'refresh-token-example',
    expiresAt,
  };
}

/** A fictional welcome reward at Bella Casa, as `get_my_rewards()` returns it. */
export function fakeReward(overrides: Partial<MyReward> = {}): MyReward {
  return {
    id: '7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6',
    code: 'K7M3QP',
    status: 'active',
    issued_at: '2026-12-15T15:00:00Z',
    expires_at: '2026-12-29T15:00:00Z',
    redeemed_at: null,
    rules_snapshot: {
      kind: 'welcome',
      minSpendCents: 2000,
      dineInOnly: true,
      validDays: null,
      validTime: null,
      expiryDays: 14,
    },
    title: 'Welcome to Bella Casa',
    reward_description: 'A free tiramisu with your first meal.',
    restaurant_slug: 'bella-casa',
    restaurant_name: 'Bella Casa',
    logo_path: null,
    theme: null,
    page_theme: null,
    first_name: 'Sam',
    currency: 'CAD',
    timezone: 'America/Toronto',
    ...overrides,
  };
}
