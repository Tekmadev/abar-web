import { z } from 'zod';

import { MAX_STAFF_ACTIVITY, MAX_STAFF_NAME_LENGTH, MAX_TODAYS_REDEMPTIONS } from '../constants';
import { isStaffPin } from '../rules/pins';
import {
  Cents,
  CurrencyCode,
  DaysOfWeek,
  RewardCode,
  Timestamp,
  TimeZoneName,
  Uuid,
} from './common';
import { OrdersDevice } from './orders-screen';
import { RestaurantTheme } from './restaurant';
import { PointsReward, REWARD_STATUSES, TimeWindow } from './rewards';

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

/** What the activity lists hold: every try with a code or a PIN, and every bill. */
export const ACTIVITY_RESULTS = [...REDEMPTION_RESULTS, 'points', 'points_undone'] as const;

/** One thing that happened at the counter, as staff and owners read it. */
export const RedemptionActivity = z.object({
  id: Uuid,
  at: Timestamp,
  result: z.enum(ACTIVITY_RESULTS),
  /** The code as it was tried; null for a PIN, which is never kept. */
  code: z.string().nullable(),
  staff_name: z.string().nullable(),
  /** The Orders screen it happened on ("Kitchen"). */
  screen: z.string().nullable(),
  /** What the reward gives, in the offer's words ("A free tiramisu"). */
  reward: z.string().nullable(),
  guest_first_name: z.string().nullable(),
  /** For a bill: the points it gave, and the bill as staff typed it. */
  points: z.int().nullable().default(null),
  amount_cents: Cents.nullable().default(null),
  currency: CurrencyCode.nullable().default(null),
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
  /** What a point costs here; null when this restaurant gives no points for spending. */
  cents_per_point: z.int().min(1).nullable().default(null),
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
  /** The offer it came with ("Welcome to Bella Casa"). For a reward bought with points, what to give. */
  title: z.string(),
  /**
   * What to give ("A free tiramisu"): the line staff need first. For a reward
   * bought with points, more about it, or an empty string.
   */
  description: z.string(),
  /** What the guest paid in points; null for a gift, and before shared 0.2.23. */
  points_spent: z.int().min(1).nullable().default(null),
  /** From when it can be used, for a gift for the next visit; null for at once. */
  starts_at: Timestamp.nullable().default(null),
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
  z.object({ ok: z.literal(true), reward: StaffReward }),
  /** The reward needs a minimum spend, and the caller did not say staff checked the bill. */
  z.object({
    ok: z.literal(false),
    error: z.literal('confirm_min_spend'),
    reward: StaffReward,
  }),
  ...RedeemRefused,
]);
export type RedeemRewardResult = z.infer<typeof RedeemRewardResult>;

/** A bill typed earlier on the same visit. */
export const RecentBill = z.object({
  at: Timestamp,
  amount_cents: Cents,
  points: z.int().min(1),
  staff_name: z.string().nullable(),
});
export type RecentBill = z.infer<typeof RecentBill>;

const CounterRefused = [
  z.object({
    ok: z.literal(false),
    /** As for reward codes. `not_found`: no guest has this account code. */
    error: z.enum(['signed_out', 'locked', 'not_found']),
  }),
  z.object({ ok: z.literal(false), error: z.literal('rate_limited'), retry_at: Timestamp }),
] as const;

/** `find_guest()`: whose account code was scanned, before their bill is typed. */
export const FindGuestResult = z.union([
  z.object({
    ok: z.literal(true),
    guest: z.object({
      first_name: z.string(),
      /** Null for someone new to this restaurant. */
      joined_at: Timestamp.nullable(),
      visit_number: z.int().min(1),
      points_balance: z.int().min(0),
    }),
    /** What they ordered through Abar on this visit, which comes off the bill. */
    order_cents: Cents,
    /**
     * What everyone at their table ordered in a group with them, which comes off a bill for the
     * whole table (`p_for_table`). Null when they were not in a group with others who had
     * something. Missing before 0.2.26's migration.
     */
    table_order_cents: Cents.nullish(),
    recent_bill: RecentBill.nullable(),
  }),
  ...CounterRefused,
]);
export type FindGuestResult = z.infer<typeof FindGuestResult>;

/** What a bill gave a guest. */
export const BillReceipt = z.object({
  id: Uuid,
  /** Null once the guest's account is deleted. */
  guest_first_name: z.string().nullable(),
  amount_cents: Cents,
  order_cents: Cents,
  currency: CurrencyCode,
  points: z.int().min(1),
  /** The guest's points at this restaurant now. */
  points_balance: z.int().min(0),
  undo_until: Timestamp,
  undone: z.boolean(),
});
export type BillReceipt = z.infer<typeof BillReceipt>;

/** `add_bill()`: the points were given, or why not. */
export const AddBillResult = z.union([
  z.object({ ok: z.literal(true), bill: BillReceipt }),
  z.object({
    ok: z.literal(false),
    /** `no_points`: the restaurant gives none, or the Abar orders cover the whole bill. */
    error: z.enum(['invalid_amount', 'no_points']),
  }),
  /** This visit has a bill already: is this another one? */
  z.object({
    ok: z.literal(false),
    error: z.literal('confirm_again'),
    recent_bill: RecentBill,
  }),
  ...CounterRefused,
]);
export type AddBillResult = z.infer<typeof AddBillResult>;

/** `undo_bill()`: the points were taken back, or why not. */
export const UndoBillResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), bill: BillReceipt }),
  z.object({
    ok: z.literal(false),
    /** `spent`: the guest has used the points. */
    error: z.enum(['signed_out', 'locked', 'not_found', 'too_late', 'spent']),
  }),
]);
export type UndoBillResult = z.infer<typeof UndoBillResult>;

/** What Realtime sends on `points:<guest id>` when a guest's points change. */
export const PointsBroadcast = z.object({
  operation: z.literal('INSERT'),
  record: z.object({
    restaurant_id: Uuid,
    /** How many points came (or went, below zero). */
    delta: z.int(),
    reason: z.string(),
    points_balance: z.int().min(0),
  }),
});
export type PointsBroadcast = z.infer<typeof PointsBroadcast>;

/** The private Realtime topic of a guest's points, which only they may join (`guests.id`). */
export const pointsTopic = (guestId: string): string => `points:${guestId}`;

/** A reward for points on the owner's Rewards page. */
export const ManagedPointsReward = PointsReward.extend({
  /** On offer now. Guests who already have it can use it either way. */
  active: z.boolean(),
  /** How often guests got it, and how many of those they used. */
  claimed_count: z.int().min(0),
  redeemed_count: z.int().min(0),
});
export type ManagedPointsReward = z.infer<typeof ManagedPointsReward>;

/** `get_points_rewards()`: the owner's Rewards page. Rewards on offer first, then cheapest first. */
export const PointsRewardsPage = z.object({
  currency: CurrencyCode,
  timezone: TimeZoneName,
  /** What one point costs to earn; null when the restaurant gives none. */
  cents_per_point: z.int().min(1).nullable(),
  rewards: z.array(ManagedPointsReward),
});
export type PointsRewardsPage = z.infer<typeof PointsRewardsPage>;

/** Why `save_points_reward()` or `set_points_reward_active()` changed nothing. */
export const POINTS_REWARD_ERRORS = [
  /** No such reward at a restaurant the caller runs. */
  'not_found',
  'invalid_title',
  'invalid_details',
  'invalid_price',
  'invalid_min_spend',
  'invalid_days',
  'invalid_expiry',
  'too_many',
] as const;
export type PointsRewardError = (typeof POINTS_REWARD_ERRORS)[number];

/** The answer of `save_points_reward()` and `set_points_reward_active()`. */
export const PointsRewardChangeResult = z.union([
  z.object({ ok: z.literal(true), reward: ManagedPointsReward }),
  z.object({ ok: z.literal(false), error: z.enum(POINTS_REWARD_ERRORS) }),
]);
export type PointsRewardChangeResult = z.infer<typeof PointsRewardChangeResult>;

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
  /** The restaurant's, which the page's times are shown in. */
  timezone: z.string().min(1),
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
