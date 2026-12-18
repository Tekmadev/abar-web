import { describe, expect, it } from 'vitest';

import { fakePointsReward, PIZZA } from '@/test/rewards-fixture';

import { pointsRewardRules, rateLine, shortWeekday, spendFor } from './reward-labels';

describe('reward labels', () => {
  it('says how points are earned, in whole dollars when the rate allows', () => {
    expect(rateLine(10, 'CAD')).toBe('They earn 10 points for every $1 they spend.');
    expect(rateLine(100, 'CAD')).toBe('They earn 1 point for every $1 they spend.');
    expect(rateLine(30, 'CAD')).toBe('They earn 1 point for every $0.30 they spend.');
    expect(rateLine(250, 'CAD')).toBe('They earn 1 point for every $2.50 they spend.');
    expect(rateLine(null, 'CAD')).toMatch(/gives no points/);
  });

  it('turns a price in points into what a guest spends', () => {
    expect(spendFor(1000, 10, 'CAD')).toBe('$100');
    expect(spendFor(1255, 10, 'CAD')).toBe('$125.50');
    expect(spendFor(1000, null, 'CAD')).toBeNull();
  });

  it('lists the rules of a reward, the days to use it first', () => {
    expect(pointsRewardRules(fakePointsReward(), 'CAD')).toEqual(['Use within 30 days']);
    expect(pointsRewardRules(PIZZA, 'CAD')).toEqual([
      'Use within 14 days',
      'On a bill of $30 or more',
      'Only when they eat here',
      'On Monday, Tuesday, Wednesday and Thursday',
    ]);
  });

  it('names the days in short, Sunday first', () => {
    expect([0, 3, 6].map(shortWeekday)).toEqual(['Sun', 'Wed', 'Sat']);
  });
});
