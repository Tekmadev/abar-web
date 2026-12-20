import { describe, expect, it } from 'vitest';

import { PeriodNumbers, RestaurantNumbers } from './numbers';

const period = {
  scans: 312,
  new_guests: 48,
  visitors: 40,
  returning: 11,
  rewards_claimed: 41,
  rewards_redeemed: 17,
  orders: 120,
  order_cents: 342_050,
  ratings: 12,
  stars: 4.3,
};
const numbers = {
  days: 7,
  currency: 'CAD',
  status: 'live',
  opened_on: '2026-11-02',
  from: '2026-12-14',
  to: '2026-12-20',
  now: period,
  before: { ...period, ratings: 0, stars: null },
  next: { codes: true, scanned: true, gift: true, rewards: false, staff: true, waiting: 24 },
};

describe('RestaurantNumbers', () => {
  it("reads get_restaurant_numbers()'s answer", () => {
    expect(RestaurantNumbers.parse(numbers)).toEqual(numbers);
    expect(RestaurantNumbers.parse({ ...numbers, opened_on: null }).opened_on).toBeNull();
  });

  it('knows only the days an owner can choose', () => {
    expect(RestaurantNumbers.safeParse({ ...numbers, days: 8 }).success).toBe(false);
  });

  it('takes no number below nought, and no stars out of range', () => {
    expect(PeriodNumbers.safeParse({ ...period, scans: -1 }).success).toBe(false);
    expect(PeriodNumbers.safeParse({ ...period, stars: 5.1 }).success).toBe(false);
  });
});
