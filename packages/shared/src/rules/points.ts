import { DEFAULT_CENTS_PER_POINT, MAX_POINTS_PER_SPEND } from '../constants';
import type { PointsReward } from '../schemas/rewards';

/**
 * The points a restaurant gives for an amount spent, before tax and tip: one for every
 * `centsPerPoint` of its settings (0 gives none), whole points only. For showing what an order
 * will earn; the database decides when it is served (`private.points_for_spend`).
 */
export function pointsForSpend(
  cents: number,
  settings: { readonly centsPerPoint?: number | undefined } = {},
): number {
  const rate = settings.centsPerPoint ?? DEFAULT_CENTS_PER_POINT;
  if (rate === 0 || cents <= 0) return 0;
  return Math.min(Math.floor(cents / rate), MAX_POINTS_PER_SPEND);
}

/**
 * The reward a guest's progress counts toward: the cheapest one they cannot afford yet, or null
 * when they can have any of them (or there are none). Nothing is given by itself: the guest picks.
 */
export function nextPointsReward<T extends Pick<PointsReward, 'points_price'>>(
  balance: number,
  rewards: readonly T[],
): T | null {
  return rewards.reduce<T | null>(
    (next, reward) =>
      reward.points_price > balance && (next === null || reward.points_price < next.points_price)
        ? reward
        : next,
    null,
  );
}
