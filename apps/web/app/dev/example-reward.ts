import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { demoThemes } from '@tekmadev/abar-shared/theme';

/** Fixed, so the time left reads the same on every visit. */
export const EXAMPLE_NOW = new Date('2026-12-15T16:00:00Z');

/**
 * A fictional diner's welcome gift at the seed's Bella Casa, in its colors, for dev pages
 * (the component gallery and /dev/reward).
 */
export const EXAMPLE_REWARD: MyReward = {
  id: '00000000-0000-4000-8000-000000000001',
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
  theme: { colors: demoThemes['bella-casa'].colors, source: 'owner_pick' },
  page_theme: null,
  first_name: 'Sam',
  currency: 'CAD',
  timezone: 'America/Toronto',
};
