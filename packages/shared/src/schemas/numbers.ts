import { z } from 'zod';

/** How a restaurant is doing (docs/DATA_MODEL.md, "The dashboard's numbers"). */

/** How many days back its owner can look (`get_restaurant_numbers()`). */
export const NUMBERS_DAYS = [7, 30, 90] as const;
export type NumbersDays = (typeof NUMBERS_DAYS)[number];

const count = z.int().min(0);
const day = z.iso.date();

/** What a stretch of days adds up to. */
export const PeriodNumbers = z.object({
  /** QR codes scanned. */
  scans: count,
  new_guests: count,
  /** Guests who were here, and how many of them not for the first time. */
  visitors: count,
  returning: count,
  rewards_claimed: count,
  rewards_redeemed: count,
  /** Without the cancelled ones, before tax and tip. */
  orders: count,
  order_cents: count,
  ratings: count,
  /** Their average, or null without any. */
  stars: z.number().min(1).max(5).nullable(),
});
export type PeriodNumbers = z.infer<typeof PeriodNumbers>;

/** `get_restaurant_numbers()`'s answer. The days are the restaurant's own. */
export const RestaurantNumbers = z.object({
  days: z.literal(NUMBERS_DAYS),
  currency: z.string().length(3),
  status: z.enum(['draft', 'live', 'paused']),
  /** When guests could first see it, or null. */
  opened_on: day.nullable(),
  from: day,
  to: day,
  now: PeriodNumbers,
  /** As many days, right before `from`. */
  before: PeriodNumbers,
  /** What there is, to say what to do next. */
  next: z.object({
    codes: z.boolean(),
    scanned: z.boolean(),
    gift: z.boolean(),
    /** Anything to spend points on. */
    rewards: z.boolean(),
    staff: z.boolean(),
    /** Rewards guests have now and did not use yet. */
    waiting: count,
  }),
});
export type RestaurantNumbers = z.infer<typeof RestaurantNumbers>;
