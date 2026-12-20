import type { RestaurantNumbers } from '@tekmadev/abar-shared/schemas';
import { describe, expect, it } from 'vitest';

import { fakeNumbers, NO_NUMBERS } from '@/test/numbers-fixture';

import { canCompare, daysFrom, daysText, figureGroups, isQuiet, nextStep } from './home-flow';

const figure = (numbers: RestaurantNumbers, key: string) =>
  figureGroups(numbers)
    .flatMap(({ figures }) => figures)
    .find((each) => each.key === key);

describe('the days', () => {
  it('are a week, unless the address asks for others it can have', () => {
    expect(daysFrom(undefined)).toBe(7);
    expect(daysFrom('30')).toBe(30);
    expect(daysFrom('90')).toBe(90);
    expect(daysFrom('31')).toBe(7);
    expect(daysFrom(['30', '90'])).toBe(7);
  });

  it('are next to the days before, once the restaurant was open through all of those', () => {
    expect(canCompare(fakeNumbers())).toBe(true);
    expect(canCompare(fakeNumbers({ opened_on: '2026-12-07' }))).toBe(true);
    expect(canCompare(fakeNumbers({ opened_on: '2026-12-08' }))).toBe(false);
    expect(canCompare(fakeNumbers({ opened_on: null }))).toBe(true);
    // Across the new year.
    const january = { from: '2027-01-03', to: '2027-01-09' };
    expect(canCompare(fakeNumbers({ ...january, opened_on: '2026-12-27' }))).toBe(true);
    expect(canCompare(fakeNumbers({ ...january, opened_on: '2026-12-28' }))).toBe(false);
  });

  it('are said in words', () => {
    expect(daysText(fakeNumbers())).toBe(
      'December 14 to December 20, compared with the 7 days before.',
    );
    expect(daysText(fakeNumbers({ opened_on: '2026-12-13' }))).toBe(
      'December 14 to December 20. You opened on December 13.',
    );
    expect(daysText(fakeNumbers({ opened_on: '2026-12-14' }))).toBe(
      'Since you opened on December 14.',
    );
  });
});

describe('the numbers', () => {
  it('come in groups, each against the days before', () => {
    expect(figureGroups(fakeNumbers())).toEqual([
      {
        key: 'guests',
        title: 'Guests',
        figures: [
          {
            key: 'scans',
            label: 'Codes scanned',
            value: '1,312',
            change: { way: 'up', text: 'Up from 1,272' },
          },
          {
            key: 'joined',
            label: 'New guests',
            value: '48',
            change: { way: 'down', text: 'Down from 52' },
          },
          {
            key: 'returned',
            label: 'Came back',
            value: '36%',
            note: '23 of 64 guests',
            change: { way: 'up', text: 'Up from 25%' },
          },
        ],
      },
      {
        key: 'rewards',
        title: 'Rewards',
        figures: [
          {
            key: 'claimed',
            label: 'Claimed',
            value: '41',
            change: { way: 'same', text: 'Same as before' },
          },
          {
            key: 'used',
            label: 'Used',
            value: '17',
            change: { way: 'same', text: 'Same as before' },
          },
          { key: 'waiting', label: 'Not used yet', value: '0', note: 'Right now' },
        ],
      },
      {
        key: 'orders',
        title: 'Orders',
        figures: [
          {
            key: 'orders',
            label: 'Placed',
            value: '120',
            change: { way: 'same', text: 'Same as before' },
          },
          {
            key: 'total',
            label: 'Total',
            value: '$3,420.50',
            note: 'Before tax and tip',
            change: { way: 'up', text: 'Up from $2,988.00' },
          },
        ],
      },
    ]);
  });

  it('stand alone in the first days', () => {
    const first = figureGroups(fakeNumbers({ opened_on: '2026-12-16' }));
    expect(first.flatMap(({ figures }) => figures).filter(({ change }) => change)).toEqual([]);
  });

  it('say no share of nobody', () => {
    const nobody = fakeNumbers({ now: { ...NO_NUMBERS, scans: 3 } });
    expect(figure(nobody, 'returned')).toEqual({
      key: 'returned',
      label: 'Came back',
      value: '–',
      note: 'No visits counted',
      change: undefined,
    });
    const before = fakeNumbers({ before: NO_NUMBERS });
    expect(figure(before, 'returned')?.change).toBeUndefined();
    expect(figure(before, 'scans')?.change?.text).toBe('Up from 0');
  });

  it('show ratings once there are some', () => {
    expect(figure(fakeNumbers(), 'rating')).toBeUndefined();
    const { now, before } = fakeNumbers();
    const rated = fakeNumbers({
      now: { ...now, ratings: 1, stars: 4 },
      before: { ...before, ratings: 6, stars: 4.3 },
    });
    expect(figure(rated, 'rating')).toEqual({
      key: 'rating',
      label: 'Rating',
      value: '4.0',
      note: '1 rating',
      change: { way: 'down', text: 'Down from 4.3' },
    });
  });

  it('are quiet until the first guest', () => {
    const { next } = fakeNumbers();
    const quiet = { now: NO_NUMBERS, before: NO_NUMBERS };
    expect(isQuiet(fakeNumbers({ ...quiet, next: { ...next, scanned: false } }))).toBe(true);
    expect(isQuiet(fakeNumbers(quiet))).toBe(false);
    expect(isQuiet(fakeNumbers({ next: { ...next, scanned: false } }))).toBe(false);
  });
});

describe('what to do next', () => {
  const step = (missing: Partial<RestaurantNumbers['next']>) =>
    nextStep(fakeNumbers({ next: { ...fakeNumbers().next, ...missing } }));

  it('is the first thing that is missing', () => {
    expect(step({ codes: false, staff: false, scanned: false })).toBe('codes');
    expect(step({ staff: false, scanned: false })).toBe('staff');
    expect(step({ scanned: false, gift: false })).toBe('scanned');
    expect(step({ gift: false, rewards: false })).toBe('gift');
    expect(step({ rewards: false, waiting: 4 })).toBe('rewards');
  });

  it('is opening again while the restaurant is closed, whatever else is missing', () => {
    const next = { ...fakeNumbers().next, codes: false };
    expect(nextStep(fakeNumbers({ status: 'paused', next }))).toBe('paused');
  });

  it('is then the rewards that wait, or nothing', () => {
    expect(step({ waiting: 4 })).toBe('waiting');
    expect(step({})).toBeNull();
  });
});
