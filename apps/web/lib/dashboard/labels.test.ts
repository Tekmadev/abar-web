/** @vitest-environment node */
import { isEasyPin, isStaffPin } from '@tekmadev/abar-shared/rules';
import { describe, expect, it } from 'vitest';

import { fakeActivity } from '@/test/redeem-fixture';

import { activityDays, activityLine, dayOrTime } from './labels';
import { suggestPin } from './suggest-pin';

const TORONTO = 'America/Toronto';
/** 8:16 p.m. on December 16 in Toronto, already the 17th in UTC. */
const NOW = new Date('2026-12-17T01:16:00Z');

describe('dayOrTime', () => {
  it("gives the time today, and the day before that, in the restaurant's time zone", () => {
    expect(dayOrTime('2026-12-17T01:14:00Z', TORONTO, NOW)).toBe('Today, 8:14 p.m.');
    expect(dayOrTime('2026-12-16T04:59:00Z', TORONTO, NOW)).toMatch(/^Dec\.? 15$/);
    expect(dayOrTime('2025-12-16T18:00:00Z', TORONTO, NOW)).toMatch(/2025/);
  });
});

describe('activityDays', () => {
  it('groups what happened by local day, in the order it came', () => {
    const items = [
      fakeActivity({ id: 'a', at: '2026-12-17T01:14:00Z' }),
      fakeActivity({ id: 'b', at: '2026-12-16T17:00:00Z' }),
      fakeActivity({ id: 'c', at: '2026-12-16T01:00:00Z' }),
    ];
    const days = activityDays(items, TORONTO, NOW);
    expect(days.map(({ date, items: ofDay }) => [date, ofDay.map(({ id }) => id)])).toEqual([
      ['2026-12-16', ['a', 'b']],
      ['2026-12-15', ['c']],
    ]);
    expect(days[0]?.label).toBe('Today');
    expect(days[1]?.label).toMatch(/^Dec\.? 15$/);
    expect(activityDays([], TORONTO, NOW)).toEqual([]);
  });
});

/** The label with its spaces as a reader sees them. */
const line = (item: Parameters<typeof activityLine>[0]) => {
  const { title, detail } = activityLine(item);
  return [title, detail.replaceAll('\u00a0', ' ')];
};

describe('activityLine', () => {
  it('says what was given, by whom and for whom', () => {
    expect(line(fakeActivity())).toEqual([
      'A free tiramisu with your first meal.',
      'Redeemed by Ana · For Sam',
    ]);
  });

  it('says why a code was refused, and which code when no guest is known', () => {
    expect(line(fakeActivity({ result: 'already_redeemed' }))).toEqual([
      'Already used',
      'Tried by Ana · For Sam',
    ]);
    expect(
      line(
        fakeActivity({ result: 'not_found', code: 'ABCDEF', reward: null, guest_first_name: null }),
      ),
    ).toEqual(['Unknown code', 'Tried by Ana · Code ABCDEF']);
  });

  it('says what a bill was and the points it gave, so an owner can check it', () => {
    const bill = fakeActivity({
      result: 'points',
      code: null,
      reward: null,
      points: 649,
      amount_cents: 6495,
      currency: 'CAD',
    });
    expect(line(bill)).toEqual(['649 points', '$64.95 bill · Given by Ana · For Sam']);
    expect(line({ ...bill, result: 'points_undone' })).toEqual([
      '649 points taken back',
      '$64.95 bill · Given by Ana · For Sam',
    ]);
  });

  it('says only where a wrong PIN was typed', () => {
    expect(
      line(
        fakeActivity({
          result: 'invalid_pin',
          code: null,
          staff_name: null,
          reward: null,
          guest_first_name: null,
        }),
      ),
    ).toEqual(['Wrong PIN', 'On Kitchen']);
  });
});

describe('suggestPin', () => {
  it('picks PINs the database accepts, with at least three different digits', () => {
    for (let round = 0; round < 500; round += 1) {
      const pin = suggestPin();
      expect(isStaffPin(pin)).toBe(true);
      expect(isEasyPin(pin)).toBe(false);
      expect(new Set(pin).size).toBeGreaterThan(2);
    }
  });
});
