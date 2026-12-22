import type { RewardStatus } from '../db';
import type { OfferRulesSource, RewardRules } from '../schemas/rewards';
import { isInWeeklyWindow, type LocalMoment } from './time';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The rules copied into a new reward from its offer (`rewards.rules_snapshot`). */
export function rewardRulesFromOffer(offer: OfferRulesSource): RewardRules {
  const start = offer.valid_start_time;
  const end = offer.valid_end_time;
  return {
    kind: offer.kind,
    minSpendCents: offer.min_spend_cents,
    dineInOnly: offer.dine_in_only,
    validDays: offer.valid_days,
    // Postgres sends `time` as HH:MM:SS; rules keep HH:MM.
    validTime:
      start !== null && end !== null ? { start: start.slice(0, 5), end: end.slice(0, 5) } : null,
    expiryDays: offer.expiry_days,
  };
}

/** When a reward issued at `issuedAt` expires. */
export function rewardExpiresAt(issuedAt: Date, expiryDays: number): Date {
  if (!Number.isInteger(expiryDays) || expiryDays < 1) {
    throw new Error('expiryDays must be a whole number of days, at least 1.');
  }
  return new Date(issuedAt.getTime() + expiryDays * DAY_MS);
}

export interface RewardTiming {
  readonly status: RewardStatus;
  /** ISO timestamp. */
  readonly expires_at: string;
  /** ISO timestamp, for a gift for the next visit. Null, or missing, for at once. */
  readonly starts_at?: string | null;
}

/** The status a guest should see: an active reward past its expiry is expired. */
export function effectiveRewardStatus(reward: RewardTiming, now: Date): RewardStatus {
  if (reward.status === 'active' && Date.parse(reward.expires_at) <= now.getTime()) {
    return 'expired';
  }
  return reward.status;
}

/** Whether a reward is still waiting for the guest's next visit. */
export function startsLater(reward: Pick<RewardTiming, 'starts_at'>, now: Date): boolean {
  return (reward.starts_at ?? null) !== null && Date.parse(reward.starts_at ?? '') > now.getTime();
}

/** Whether the reward's day and time rules allow it at `moment` (restaurant local time). */
export function isValidAt(rules: RewardRules, moment: LocalMoment): boolean {
  if (rules.validTime === null) {
    return rules.validDays === null || rules.validDays.includes(moment.day);
  }
  return isInWeeklyWindow(moment, rules.validDays, rules.validTime.start, rules.validTime.end);
}

export type RedeemCheck =
  | {
      readonly ok: true;
      /** Shown to staff to confirm with the guest before they tap Redeem. */
      readonly conditions: { readonly minSpendCents: number | null; readonly dineInOnly: boolean };
    }
  | {
      readonly ok: false;
      readonly reason: 'expired' | 'already_redeemed' | 'void' | 'not_valid_now';
    };

/**
 * Whether a reward can be redeemed now. The names of the failure reasons match the
 * `redemption_result` enum, which records every attempt. Minimum spend and dine-in are for
 * staff to confirm, since Abar may not see the bill.
 */
export function checkRedeemable(
  reward: RewardTiming & { readonly rules_snapshot: RewardRules },
  now: Date,
  moment: LocalMoment,
): RedeemCheck {
  const status = effectiveRewardStatus(reward, now);
  if (status === 'expired') return { ok: false, reason: 'expired' };
  if (status === 'redeemed') return { ok: false, reason: 'already_redeemed' };
  if (status === 'void') return { ok: false, reason: 'void' };
  if (startsLater(reward, now)) return { ok: false, reason: 'not_valid_now' };
  if (!isValidAt(reward.rules_snapshot, moment)) return { ok: false, reason: 'not_valid_now' };
  return {
    ok: true,
    conditions: {
      minSpendCents: reward.rules_snapshot.minSpendCents,
      dineInOnly: reward.rules_snapshot.dineInOnly,
    },
  };
}

/** Whether an order of `subtotalCents` meets the reward's minimum spend. */
export function meetsMinSpend(rules: RewardRules, subtotalCents: number): boolean {
  return rules.minSpendCents === null || subtotalCents >= rules.minSpendCents;
}
