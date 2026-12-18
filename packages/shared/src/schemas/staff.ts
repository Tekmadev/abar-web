import { z } from 'zod';

import { MAX_STAFF_ACTIVITY, MAX_STAFF_NAME_LENGTH, MAX_TODAYS_REDEMPTIONS } from '../constants';
import { isStaffPin } from '../rules/pins';
import { Cents, CurrencyCode, DaysOfWeek, RewardCode, Timestamp, Uuid } from './common';
import { OrdersDevice } from './orders-screen';
import { RestaurantTheme } from './restaurant';
import { REWARD_STATUSES, TimeWindow } from './rewards';

/**
 * Staff redeem and the owner's staff page (docs/DATA_MODEL.md, "Staff and redeeming"). Redeeming
 * happens on a restaurant's Orders screen, unlocked with a staff member's PIN.
 */

/** What happened with a code or a PIN: the `redemption_result` enum, kept for every attempt. */
export const REDEMPTION_RESULTS = [
  'redeemed',
  'not_found',
  'expired',
  'already_redeemed',
  'void',
  'not_valid_now',
  'invalid_pin',
  'rate_limited',
] as const;
export type RedemptionResult = (typeof REDEMPTION_RESULTS)[number];

/** A staff member's PIN, 4 to 6 digits. */
export const StaffPin = z.string().refine(isStaffPin, { error: 'A PIN is 4 to 6 digits.' });

/** Someone's name as the owner types it. */
export const StaffName = z.string().trim().min(1).max(MAX_STAFF_NAME_LENGTH);

/** Who the redeem screen is unlocked for. */
export const RedeemingStaff = z.object({ id: Uuid, name: z.string().min(1) });
export type RedeemingStaff = z.infer<typeof RedeemingStaff>;

/** One thing that happened with a code or a PIN, as staff and owners read it. */
export const RedemptionActivity = z.object({
  id: Uuid,
  at: Timestamp,
  result: z.enum(REDEMPTION_RESULTS),
  /** The code as it was tried; null for a PIN, which is never kept. */
  code: z.string().nullable(),
  staff_name: z.string().nullable(),
  /** The Orders screen it happened on ("Kitchen"). */
  screen: z.string().nullable(),
  /** What the reward gives, in the offer's words ("A free tiramisu with your first meal."). */
  reward: z.string().nullable(),
  guest_first_name: z.string().nullable(),
});
export type RedemptionActivity = z.infer<typeof RedemptionActivity>;

/**
 * `get_redeem_screen()`: what the redeem screen starts with, or null when the caller is not an
 * active Orders screen. `staff` is null while it is locked, and `today` is empty then.
 */
export const RedeemScreen = z.object({
  restaurant: z.object({
    id: Uuid,
    slug: z.string().min(1),
    name: z.string().min(1),
    logo_path: z.string().nullable(),
    /** A theme that no longer passes the checks falls back to Abar's, as on diner pages. */
    theme: RestaurantTheme.nullable().catch(null),
    timezone: z.string().min(1),
    currency: CurrencyCode,
  }),
  device: OrdersDevice,
  staff: RedeemingStaff.nullable(),
  /** Whether anyone here has a PIN: until then nobody can unlock the screen. */
  staff_ready: z.boolean(),
  /** After too many wrong PINs: when the next one may be tried. */
  locked_until: Timestamp.nullable(),
  today: z.array(RedemptionActivity).max(MAX_TODAYS_REDEMPTIONS),
  server_time: Timestamp,
});
export type RedeemScreen = z.infer<typeof RedeemScreen>;

/** `unlock_redeem()`'s answer to a PIN. */
export const UnlockRedeemResult = z.union([
  z.object({
    ok: z.literal(true),
    staff: RedeemingStaff,
    today: z.array(RedemptionActivity).max(MAX_TODAYS_REDEMPTIONS),
  }),
  z.object({
    ok: z.literal(false),
    error: z.literal('invalid_pin'),
    tries_left: z.int().min(1),
  }),
  z.object({ ok: z.literal(false), error: z.literal('rate_limited'), retry_at: Timestamp }),
  z.object({
    ok: z.literal(false),
    /** Not an Orders screen any more, or nobody here has a PIN yet. */
    error: z.enum(['signed_out', 'no_staff']),
  }),
]);
export type UnlockRedeemResult = z.infer<typeof UnlockRedeemResult>;

/**
 * A guest's reward as staff see it: what to give, what to check, and nothing more about the
 * guest than their first name and visits here.
 */
export const StaffReward = z.object({
  id: Uuid,
  code: RewardCode,
  /** The offer it came with ("Welcome to Bella Casa"). */
  title: z.string(),
  /** What to give ("A free tiramisu with your first meal."): the line staff need first. */
  description: z.string(),
  /** The reward's own copy of its rules (`rewards.rules_snapshot`). */
  rules: z.object({
    minSpendCents: Cents.nullable(),
    dineInOnly: z.boolean(),
    validDays: DaysOfWeek.nullable(),
    validTime: TimeWindow.nullable(),
  }),
  expires_at: Timestamp,
  redeemed_at: Timestamp.nullable(),
  /** The staff member who redeemed it. */
  redeemed_by: z.string().nullable(),
  guest: z.object({
    first_name: z.string(),
    joined_at: Timestamp,
    /** Which visit this is for the guest, counting today's. */
    visit_number: z.int().min(1),
  }),
});
export type StaffReward = z.infer<typeof StaffReward>;

/** Why a known reward cannot be used: `checkRedeemable()` gives the same reasons. */
export const REWARD_REFUSALS = ['expired', 'already_redeemed', 'void', 'not_valid_now'] as const;
export type RewardRefusal = (typeof REWARD_REFUSALS)[number];

const RedeemRefused = [
  z.object({
    ok: z.literal(false),
    /**
     * `signed_out`: not an Orders screen any more. `locked`: it needs a PIN. `not_found`: this
     * restaurant has no such code (another restaurant's is unknown here too).
     */
    error: z.enum(['signed_out', 'locked', 'not_found']),
  }),
  z.object({ ok: z.literal(false), error: z.literal('rate_limited'), retry_at: Timestamp }),
  z.object({ ok: z.literal(false), error: z.enum(REWARD_REFUSALS), reward: StaffReward }),
] as const;

/** `check_reward()`: whether a code can be redeemed now, without redeeming it. */
export const CheckRewardResult = z.union([
  z.object({ ok: z.literal(true), reward: StaffReward }),
  ...RedeemRefused,
]);
export type CheckRewardResult = z.infer<typeof CheckRewardResult>;

/** `redeem_reward()`: the reward is used, or why not. */
export const RedeemRewardResult = z.union([
  z.object({
    ok: z.literal(true),
    reward: StaffReward,
    /** What the visit earned: 0 when today's visit was counted already. */
    points_earned: z.int().min(0),
    points_balance: z.int(),
  }),
  /** The reward needs a minimum spend, and the caller did not say staff checked the bill. */
  z.object({
    ok: z.literal(false),
    error: z.literal('confirm_min_spend'),
    reward: StaffReward,
  }),
  ...RedeemRefused,
]);
export type RedeemRewardResult = z.infer<typeof RedeemRewardResult>;

/** Someone who may redeem: `get_staff()`. Whether they have a PIN, never the PIN. */
export const StaffMember = z.object({
  id: Uuid,
  name: z.string().min(1),
  active: z.boolean(),
  has_pin: z.boolean(),
  last_used_at: Timestamp.nullable(),
  redeemed_30_days: z.int().min(0),
});
export type StaffMember = z.infer<typeof StaffMember>;

/** `get_staff()`: the owner's staff page. Active people come first. */
export const StaffPage = z.object({
  staff: z.array(StaffMember),
  activity: z.array(RedemptionActivity).max(MAX_STAFF_ACTIVITY),
  server_time: Timestamp,
});
export type StaffPage = z.infer<typeof StaffPage>;

/** Why `add_staff()` or `set_staff_pin()` did not give someone a PIN. */
export const STAFF_ERRORS = [
  /** No such person at a restaurant the caller runs. */
  'not_found',
  'invalid_name',
  'invalid_pin',
  'easy_pin',
  /** A colleague has this PIN: a PIN says who is at the screen. */
  'pin_taken',
  'too_many',
] as const;
export type StaffError = (typeof STAFF_ERRORS)[number];

/** The answer of `add_staff()`, `set_staff_pin()` and `remove_staff()`. */
export const StaffChangeResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), staff: StaffMember }),
  z.object({ ok: z.literal(false), error: z.enum(STAFF_ERRORS) }),
]);
export type StaffChangeResult = z.infer<typeof StaffChangeResult>;

/** What Realtime sends on `reward:<reward id>` when a reward is redeemed or stops being valid. */
export const RewardBroadcast = z.object({
  operation: z.literal('UPDATE'),
  record: z.object({
    id: Uuid,
    restaurant_id: Uuid,
    status: z.enum(REWARD_STATUSES),
    redeemed_at: Timestamp.nullable(),
  }),
});
export type RewardBroadcast = z.infer<typeof RewardBroadcast>;

/** The private Realtime topic of one reward, which only its guest may join. */
export const rewardTopic = (rewardId: string): string => `reward:${rewardId}`;
