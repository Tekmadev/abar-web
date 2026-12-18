import { z } from 'zod';

import { MAX_REWARD_EXPIRY_DAYS } from '../constants';
import {
  Cents,
  CurrencyCode,
  DaysOfWeek,
  RewardCode,
  Slug,
  TimeOfDay,
  Timestamp,
  TimeZoneName,
  Uuid,
} from './common';
import { ReadPageTheme, RESTAURANT_STATUSES, RestaurantTheme } from './restaurant';

export const OFFER_KINDS = ['welcome', 'birthday', 'winback', 'referral', 'custom'] as const;
export const REWARD_STATUSES = ['active', 'redeemed', 'expired', 'void'] as const;

/** A daily time window. An `end` earlier than `start` runs past midnight. */
export const TimeWindow = z
  .strictObject({ start: TimeOfDay, end: TimeOfDay })
  .refine((window) => window.start.slice(0, 5) !== window.end.slice(0, 5), {
    error: 'Start and end must differ.',
  });
export type TimeWindow = z.infer<typeof TimeWindow>;

/**
 * `rewards.rules_snapshot`: the offer's rules copied when the reward is issued, so later
 * edits to the offer never change a reward a guest already holds.
 */
export const RewardRules = z.strictObject({
  kind: z.enum(OFFER_KINDS),
  minSpendCents: Cents.nullable(),
  dineInOnly: z.boolean(),
  /** Null means every day. */
  validDays: DaysOfWeek.nullable(),
  /** Null means all day. */
  validTime: TimeWindow.nullable(),
  expiryDays: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type RewardRules = z.infer<typeof RewardRules>;

/** The fields of an `offers` row that become a reward's rules. */
export const OfferRulesSource = z.object({
  kind: z.enum(OFFER_KINDS),
  min_spend_cents: Cents.nullable(),
  dine_in_only: z.boolean(),
  valid_days: DaysOfWeek.nullable(),
  valid_start_time: TimeOfDay.nullable(),
  valid_end_time: TimeOfDay.nullable(),
  expiry_days: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type OfferRulesSource = z.infer<typeof OfferRulesSource>;

/** What the redemption rules need to know about a reward. */
export const RewardState = z.object({
  id: Uuid,
  status: z.enum(REWARD_STATUSES),
  issued_at: Timestamp,
  expires_at: Timestamp,
  rules_snapshot: RewardRules,
});
export type RewardState = z.infer<typeof RewardState>;

/**
 * What `claim_welcome()` answers. `claimed` and `already_claimed` come with the reward; the
 * others say why there is no gift: the number's gift went to another account, the restaurant has
 * no welcome gift right now, there is no live restaurant at that address, or the caller has not
 * finished signing up (email and terms).
 */
export const CLAIM_WELCOME_RESULTS = [
  'claimed',
  'already_claimed',
  'claimed_on_another_account',
  'no_offer',
  'unavailable',
  'sign_up_needed',
] as const;
export type ClaimWelcomeResultCode = (typeof CLAIM_WELCOME_RESULTS)[number];

/** One row of `claim_welcome()`. A reward id comes exactly with `claimed` and `already_claimed`. */
export const ClaimWelcomeResult = z
  .object({
    result: z.enum(CLAIM_WELCOME_RESULTS),
    reward_id: Uuid.nullable(),
  })
  .refine(
    ({ result, reward_id }) =>
      (result === 'claimed' || result === 'already_claimed') === (reward_id !== null),
    { error: 'A reward id comes with claimed and already_claimed only.', path: ['reward_id'] },
  );
export type ClaimWelcomeResult = z.infer<typeof ClaimWelcomeResult>;

/** One row of `get_my_rewards()`: a diner's reward with its offer and restaurant. */
export const MyReward = z.object({
  id: Uuid,
  code: RewardCode,
  /** As stored: an active reward past `expires_at` is expired (`effectiveRewardStatus`). */
  status: z.enum(REWARD_STATUSES),
  issued_at: Timestamp,
  expires_at: Timestamp,
  redeemed_at: Timestamp.nullable(),
  rules_snapshot: RewardRules,
  title: z.string(),
  reward_description: z.string(),
  restaurant_slug: Slug,
  restaurant_name: z.string(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable(),
  page_theme: ReadPageTheme,
  first_name: z.string(),
  /**
   * The restaurant's currency and time zone, for showing a reward offline (its minimum spend,
   * and its dates in the restaurant's time). Missing from a database before shared 0.2.17.
   */
  currency: CurrencyCode.optional(),
  timezone: TimeZoneName.optional(),
  /**
   * What the guest paid for it in points; null for a reward that was a gift. Missing from a
   * database before shared 0.2.23.
   */
  points_spent: z.int().min(1).nullable().optional(),
});
export type MyReward = z.infer<typeof MyReward>;

/** A reward guests can get with points. Its rules are the ones its reward will have. */
export const PointsReward = z.object({
  id: Uuid,
  /** What the guest gets: "Free tiramisu". */
  title: z.string().min(1),
  /** More about it, or an empty string. */
  description: z.string(),
  photo_path: z.string().nullable(),
  points_price: z.int().min(1),
  min_spend_cents: Cents.nullable(),
  dine_in_only: z.boolean(),
  /** Null means every day. */
  valid_days: DaysOfWeek.nullable(),
  /** Null means all day. */
  valid_time: TimeWindow.nullable(),
  /** How long the guest has to use it, from when they get it. */
  expiry_days: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type PointsReward = z.infer<typeof PointsReward>;

/** A diner's points at one restaurant, and what they can get for them. */
export const RestaurantPoints = z.object({
  slug: Slug,
  name: z.string(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable(),
  page_theme: ReadPageTheme,
  /** A paused restaurant keeps the points and lists no rewards. */
  status: z.enum(RESTAURANT_STATUSES),
  currency: CurrencyCode,
  timezone: TimeZoneName,
  points_balance: z.int().min(0),
  /** What one point costs to earn: 10 is 10 points per dollar. Null gives no points. */
  cents_per_point: z.int().min(1).nullable(),
  /** Cheapest first, the ones the diner cannot afford yet too. */
  rewards: z.array(PointsReward),
});
export type RestaurantPoints = z.infer<typeof RestaurantPoints>;

/**
 * `get_my_points()`: every restaurant the diner joined, newest visit first. With `p_slug`, that
 * restaurant alone, also before they joined it.
 */
export const MyPoints = z.array(RestaurantPoints);
export type MyPoints = z.infer<typeof MyPoints>;

/** Why `claim_points_reward()` gave no reward. No points are taken then. */
export const CLAIM_POINTS_REWARD_ERRORS = [
  /** No guest profile, no email, or the terms are not accepted yet. */
  'sign_up_needed',
  /** The restaurant stopped offering it, or is not live. */
  'unavailable',
  /** The price is not the one the guest saw: show the new one and ask again. */
  'price_changed',
  'not_enough_points',
] as const;
export type ClaimPointsRewardError = (typeof CLAIM_POINTS_REWARD_ERRORS)[number];

/** What `claim_points_reward()` answers. */
export const ClaimPointsRewardResult = z.union([
  z.object({
    ok: z.literal(true),
    /** As `get_my_rewards()` lists it, with its code. */
    reward: MyReward,
    /** What is left. */
    points_balance: z.int().min(0),
  }),
  z.object({ ok: z.literal(false), error: z.enum(['sign_up_needed', 'unavailable']) }),
  z.object({
    ok: z.literal(false),
    error: z.literal('price_changed'),
    points_price: z.int().min(1),
  }),
  z.object({
    ok: z.literal(false),
    error: z.literal('not_enough_points'),
    points_balance: z.int().min(0),
    points_price: z.int().min(1),
  }),
]);
export type ClaimPointsRewardResult = z.infer<typeof ClaimPointsRewardResult>;
