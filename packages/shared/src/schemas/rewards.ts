import { z } from 'zod';

import { MAX_REWARD_EXPIRY_DAYS } from '../constants';
import { Cents, DaysOfWeek, TimeOfDay, Timestamp, Uuid } from './common';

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
