/**
 * The dashboard's numbers in the Supabase stand-in (supabase-mock.ts), as `get_restaurant_numbers`
 * answers them (docs/DATA_MODEL.md, "The dashboard's numbers"): made up for the seed's restaurants,
 * and the scans a test really made for the ones it opened.
 */
import type { PeriodNumbers, RestaurantNumbers } from '@tekmadev/abar-shared/schemas';

type Days = RestaurantNumbers['days'];

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
export const isDays = (days: unknown): days is Days => days === 7 || days === 30 || days === 90;

const NOTHING: PeriodNumbers = {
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

/** A busy restaurant: the more days, the more of everything. */
const BUSY: Record<Days, readonly [now: PeriodNumbers, before: PeriodNumbers]> = {
  7: [
    {
      scans: 312,
      new_guests: 48,
      visitors: 64,
      returning: 23,
      rewards_claimed: 41,
      rewards_redeemed: 17,
      orders: 120,
      order_cents: 342_050,
      ratings: 0,
      stars: null,
    },
    {
      scans: 272,
      new_guests: 52,
      visitors: 60,
      returning: 18,
      rewards_claimed: 41,
      rewards_redeemed: 12,
      orders: 104,
      order_cents: 298_800,
      ratings: 0,
      stars: null,
    },
  ],
  30: [
    {
      scans: 1284,
      new_guests: 205,
      visitors: 231,
      returning: 92,
      rewards_claimed: 188,
      rewards_redeemed: 74,
      orders: 486,
      order_cents: 1_384_225,
      ratings: 0,
      stars: null,
    },
    {
      scans: 1190,
      new_guests: 214,
      visitors: 220,
      returning: 81,
      rewards_claimed: 196,
      rewards_redeemed: 61,
      orders: 455,
      order_cents: 1_291_900,
      ratings: 0,
      stars: null,
    },
  ],
  90: [
    {
      scans: 3702,
      new_guests: 611,
      visitors: 540,
      returning: 248,
      rewards_claimed: 560,
      rewards_redeemed: 203,
      orders: 1398,
      order_cents: 3_980_475,
      ratings: 0,
      stars: null,
    },
    {
      scans: 3518,
      new_guests: 590,
      visitors: 502,
      returning: 216,
      rewards_claimed: 541,
      rewards_redeemed: 188,
      orders: 1322,
      order_cents: 3_742_600,
      ratings: 0,
      stars: null,
    },
  ],
};

const frame = (days: Days) => ({ days, from: daysAgo(days - 1), to: daysAgo(0) });

/** The numbers of one of the seed's restaurants, open since long ago, with nothing missing. */
export function seedNumbers(profile: Record<string, unknown>, days: Days): RestaurantNumbers {
  const [now, before] = BUSY[days];
  return {
    ...frame(days),
    currency: String(profile.currency),
    status: profile.status as RestaurantNumbers['status'],
    opened_on: '2026-01-05',
    now,
    before,
    next: { codes: true, scanned: true, gift: true, rewards: true, staff: true, waiting: 24 },
  };
}

/** What the stand-in knows of a restaurant a test made. */
export interface MadeFacts {
  currency: string;
  status: RestaurantNumbers['status'];
  openedAt: string | null;
  codes: boolean;
  gift: boolean;
  scans: number;
}

export const madeNumbers = (facts: MadeFacts, days: Days): RestaurantNumbers => ({
  ...frame(days),
  currency: facts.currency,
  status: facts.status,
  opened_on: facts.openedAt?.slice(0, 10) ?? null,
  now: { ...NOTHING, scans: facts.scans },
  before: NOTHING,
  next: {
    codes: facts.codes,
    scanned: facts.scans > 0,
    gift: facts.gift,
    rewards: false,
    staff: false,
    waiting: 0,
  },
});
