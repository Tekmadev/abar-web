import type { PeriodNumbers, RestaurantNumbers } from '@tekmadev/abar-shared/schemas';

export const NO_NUMBERS: PeriodNumbers = {
  scans: 0,
  new_guests: 0,
  visitors: 0,
  returning: 0,
  rewards_claimed: 0,
  rewards_redeemed: 0,
  orders: 0,
  order_cents: 0,
  ratings: 0,
  stars: null,
};

const NOW: PeriodNumbers = {
  scans: 1312,
  new_guests: 48,
  visitors: 64,
  returning: 23,
  rewards_claimed: 41,
  rewards_redeemed: 17,
  orders: 120,
  order_cents: 342_050,
  ratings: 0,
  stars: null,
};

/** A week of Bella Casa (fictional), open since long ago, with nothing missing. */
export const fakeNumbers = (overrides: Partial<RestaurantNumbers> = {}): RestaurantNumbers => ({
  days: 7,
  currency: 'CAD',
  status: 'live',
  opened_on: '2026-01-05',
  from: '2026-12-14',
  to: '2026-12-20',
  now: NOW,
  before: { ...NOW, scans: 1272, new_guests: 52, returning: 16, order_cents: 298_800 },
  next: { codes: true, scanned: true, gift: true, rewards: true, staff: true, waiting: 0 },
  ...overrides,
});
