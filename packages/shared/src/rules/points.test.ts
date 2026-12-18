import { describe, expect, it } from 'vitest';

import { nextPointsReward, pointsForSpend } from './points';

describe('pointsForSpend', () => {
  // The same cases as supabase/tests/database/190_staff_redeem.test.sql.
  it('gives ten points for each dollar, or what the restaurant sets', () => {
    expect(pointsForSpend(4275)).toBe(427);
    expect(pointsForSpend(4275, {})).toBe(427);
    expect(pointsForSpend(4275, { centsPerPoint: 100 })).toBe(42);
    expect(pointsForSpend(4275, { centsPerPoint: 5000 })).toBe(0);
  });

  it('gives nothing when points are off or nothing was spent, and has a most', () => {
    expect(pointsForSpend(4275, { centsPerPoint: 0 })).toBe(0);
    expect(pointsForSpend(0)).toBe(0);
    expect(pointsForSpend(-500, { centsPerPoint: 1 })).toBe(0);
    expect(pointsForSpend(100_000_000, { centsPerPoint: 1 })).toBe(100_000);
  });
});

describe('nextPointsReward', () => {
  const rewards = [5000, 1000, 1600].map((points_price) => ({ points_price }));

  it('is the cheapest reward the guest cannot afford yet, in any order', () => {
    expect(nextPointsReward(0, rewards)?.points_price).toBe(1000);
    expect(nextPointsReward(999, rewards)?.points_price).toBe(1000);
    expect(nextPointsReward(1000, rewards)?.points_price).toBe(1600);
    expect(nextPointsReward(4999, rewards)?.points_price).toBe(5000);
  });

  it('is nothing when they can have any, or there are none', () => {
    expect(nextPointsReward(5000, rewards)).toBeNull();
    expect(nextPointsReward(40, [])).toBeNull();
  });
});
