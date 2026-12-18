import { DEFAULT_CENTS_PER_POINT, MAX_POINTS_PER_SPEND } from '../constants';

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
