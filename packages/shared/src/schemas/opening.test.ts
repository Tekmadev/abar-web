import { describe, expect, it } from 'vitest';

import { MAX_TABLES } from '../opening';
import {
  OpeningResult,
  RestaurantOpening,
  TableLabels,
  WelcomeGiftInput,
  WinbackGiftInput,
} from './opening';

const opening = {
  status: 'draft',
  opened_at: null,
  currency: 'CAD',
  takes_orders: true,
  needs: ['menu'],
  has_draft_menu: true,
  gift: {
    id: '0b0e7c3a-58a1-4c6b-9d0f-1f2e3d4c5b6a',
    title: 'Welcome to Trattoria Nonna',
    description: 'A free dessert',
    min_spend_cents: null,
    dine_in_only: true,
    expiry_days: 14,
  },
  tables: [
    {
      id: '6f9d2f0e-6b1c-4d3e-8f00-2a1b3c4d5e6f',
      label: 'Patio 3',
      code: 'ABCD2345',
      scan_count: 4,
    },
  ],
  counter: { code: 'WXYZ6789', scan_count: 0 },
};

describe('RestaurantOpening', () => {
  it("reads get_opening()'s answer", () => {
    expect(RestaurantOpening.parse(opening)).toEqual(opening);
  });

  it('reads a new restaurant, and a table without a code', () => {
    const start = { ...opening, gift: null, counter: null, tables: [] };
    expect(RestaurantOpening.parse(start)).toEqual(start);
    const bare = { ...opening, tables: [{ ...opening.tables[0], code: null }] };
    expect(RestaurantOpening.parse(bare).tables[0]?.code).toBeNull();
  });

  it('reads an answer from before some restaurants took no orders', () => {
    const { takes_orders: _, ...before } = opening;
    expect(RestaurantOpening.parse(before).takes_orders).toBe(true);
    expect(RestaurantOpening.parse({ ...opening, takes_orders: false }).takes_orders).toBe(false);
  });
});

describe('OpeningResult', () => {
  it('reads what was saved, and why something was not', () => {
    expect(OpeningResult.parse({ ok: true, opening })).toEqual({ ok: true, opening });
    const refused = { ok: false, error: 'not_ready', needs: ['details', 'menu'] };
    expect(OpeningResult.parse(refused)).toEqual(refused);
    expect(OpeningResult.safeParse({ ok: false, error: 'tired' }).success).toBe(false);
  });
});

describe('TableLabels', () => {
  it('tidies the names', () => {
    expect(TableLabels.parse([' Patio   3 ', '12'])).toEqual(['Patio 3', '12']);
  });

  it.each([
    ['none', []],
    ['an empty one', ['1', '  ']],
    ['one that is too long', ['x'.repeat(31)]],
    ['too many', Array.from({ length: MAX_TABLES + 1 }, (_, index) => String(index))],
  ])('refuses %s', (_what, labels) => {
    expect(TableLabels.safeParse(labels).success).toBe(false);
  });
});

describe('WelcomeGiftInput', () => {
  const gift = {
    description: ' A free  dessert ',
    min_spend_cents: 1500,
    dine_in_only: false,
    expiry_days: 14,
  };

  it('tidies what guests get', () => {
    expect(WelcomeGiftInput.parse(gift).description).toBe('A free dessert');
  });

  it.each([
    ['no words', { description: ' ' }],
    ['too many words', { description: 'x'.repeat(121) }],
    ['a bill of nothing', { min_spend_cents: 0 }],
    ['no time to use it', { expiry_days: 0 }],
    ['more than a year', { expiry_days: 366 }],
    ['a field it does not know', { title: 'Mine' }],
  ])('refuses %s', (_what, change) => {
    expect(WelcomeGiftInput.safeParse({ ...gift, ...change }).success).toBe(false);
    const winback = { ...gift, days_since_visit: 30 };
    expect(WinbackGiftInput.safeParse({ ...winback, ...change }).success).toBe(false);
  });

  it('takes the days without a visit for a win-back gift, a week to a year', () => {
    const days = (days_since_visit: unknown) =>
      WinbackGiftInput.safeParse({ ...gift, days_since_visit }).success;
    expect([6, 7, 365, 366, 7.5, undefined].map(days)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
