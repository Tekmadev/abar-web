import type { ManagedPointsReward, PointsRewardsPage } from '@tekmadev/abar-shared/schemas';

/** Bella Casa's rewards for points, fictional, as `get_points_rewards()` answers. */
export function fakePointsReward(
  overrides: Partial<ManagedPointsReward> = {},
): ManagedPointsReward {
  return {
    id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a',
    title: 'Free tiramisu',
    description: '',
    photo_path: null,
    points_price: 1000,
    min_spend_cents: null,
    dine_in_only: false,
    valid_days: null,
    valid_time: null,
    expiry_days: 30,
    active: true,
    claimed_count: 12,
    redeemed_count: 9,
    ...overrides,
  };
}

export const PIZZA = fakePointsReward({
  id: '8c7b6a5f-4e3d-4c2b-9a1f-0e9d8c7b6a5f',
  title: 'Any pizza, on us',
  description: 'Pick any pizza on the menu.',
  points_price: 2500,
  min_spend_cents: 3000,
  dine_in_only: true,
  valid_days: [1, 2, 3, 4],
  expiry_days: 14,
  claimed_count: 3,
  redeemed_count: 1,
});

export const ESPRESSO = fakePointsReward({
  id: '7b6a5f4e-3d2c-4b1a-8f0e-9d8c7b6a5f4e',
  title: 'Free espresso',
  points_price: 400,
  active: false,
});

export function fakePointsRewardsPage(
  overrides: Partial<PointsRewardsPage> = {},
): PointsRewardsPage {
  return {
    currency: 'CAD',
    timezone: 'America/Toronto',
    cents_per_point: 10,
    rewards: [fakePointsReward(), PIZZA, ESPRESSO],
    ...overrides,
  };
}
