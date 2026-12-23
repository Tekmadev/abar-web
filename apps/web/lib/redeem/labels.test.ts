import { describe, expect, it } from 'vitest';

import { fakeActivity, fakeStaffReward } from '@/test/redeem-fixture';

import {
  activityOutcome,
  activityRow,
  clockTime,
  guestLine,
  redeemedWhen,
  rewardWords,
  shortDate,
} from './labels';

const TORONTO = 'America/Toronto';
const NOW = new Date('2026-12-17T01:16:00Z');

describe('redeem labels', () => {
  it('gives times and dates where the restaurant is', () => {
    expect(clockTime('2026-12-17T01:14:00Z', TORONTO)).toBe('8:14 p.m.');
    expect(clockTime('2026-12-17T01:14:00Z', 'America/Halifax')).toBe('9:14 p.m.');
    expect(shortDate('2026-12-17T01:14:00Z', TORONTO, NOW)).toMatch(/^Dec\.? 16$/);
    expect(shortDate('2025-12-09T23:00:00Z', TORONTO, NOW)).toMatch(/^Dec\.? 9, 2025$/);
  });

  it('says today for a reward used today there, and the date before that', () => {
    expect(redeemedWhen('2026-12-16T17:33:00Z', TORONTO, NOW)).toBe('today at 12:33 p.m.');
    // The 16th in Toronto is the same day; 11 p.m. on the 15th is not.
    expect(redeemedWhen('2026-12-16T04:00:00Z', TORONTO, NOW)).toBe(
      'on December 15, 2026 at 11 p.m.',
    );
  });

  it('tells a first visit from the ones after', () => {
    const { guest } = fakeStaffReward();
    expect(guestLine({ ...guest, visit_number: 1 }, TORONTO, NOW)).toBe('First visit');
    expect(guestLine({ visit_number: 1, joined_at: null }, TORONTO, NOW)).toBe('First visit');
    expect(guestLine(guest, TORONTO, NOW)).toMatch(/^Visit 3 · joined Dec\.? 9$/);
  });

  it('puts the guest first, then what they got or why not', () => {
    expect(activityRow(fakeActivity())).toEqual({
      title: 'Sam',
      detail: 'A free tiramisu',
    });
    expect(activityRow(fakeActivity({ result: 'expired' }))).toEqual({
      title: 'Sam',
      detail: 'Expired',
    });
    expect(activityRow(fakeActivity({ result: 'invalid_pin', guest_first_name: null }))).toEqual({
      title: 'Wrong PIN',
      detail: 'Wrong PIN',
    });
  });

  it('gives the points of a bill, and whether they still stand', () => {
    const bill = fakeActivity({ result: 'points', code: null, reward: null, points: 1280 });
    const undone = { ...bill, result: 'points_undone' as const };
    expect(activityRow(bill)).toEqual({ title: 'Sam', detail: '1,280 points' });
    expect(activityRow(undone)).toEqual({ title: 'Sam', detail: '1,280 points taken back' });
    expect(activityRow({ ...bill, guest_first_name: null, points: 1 })).toEqual({
      title: '1 point',
      detail: '1 point',
    });
    expect(
      [bill, undone, fakeActivity(), fakeActivity({ result: 'expired' })].map(activityOutcome),
    ).toEqual(['done', 'undone', 'done', 'refused']);
  });

  it('says what to give first, for a gift and for a reward paid with points', () => {
    expect(rewardWords(fakeStaffReward())).toEqual({
      what: 'A free tiramisu',
      from: 'Welcome to Bella Casa',
      more: null,
    });
    const bought = fakeStaffReward({ title: 'Free tiramisu', description: '', points_spent: 1000 });
    expect(rewardWords(bought)).toEqual({
      what: 'Free tiramisu',
      from: 'Paid with 1,000 points',
      more: null,
    });
    expect(rewardWords({ ...bought, description: 'Made here.' }).more).toBe('Made here.');
  });

  it('says it once when the title and the description are the same', () => {
    const same = { title: 'Free tiramisu', description: 'Free tiramisu' };
    expect(rewardWords(fakeStaffReward(same))).toEqual({
      what: 'Free tiramisu',
      from: null,
      more: null,
    });
    expect(rewardWords(fakeStaffReward({ ...same, points_spent: 1000 })).more).toBeNull();
  });
});
