import { describe, expect, it } from 'vitest';

import { pointsForSpend } from './points';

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
