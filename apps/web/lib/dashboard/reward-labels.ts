import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { PointsReward } from '@tekmadev/abar-shared/schemas';

import { DINER_LOCALE, formatMoney } from '@/lib/restaurants/labels';
import { whenLines } from '@/lib/welcome/labels';

/** The words of the Rewards page: what a price in points means in money, and a reward's rules. */

/**
 * "They earn 10 points for every $1 they spend." A rate that does not divide a dollar is told by
 * the point: "1 point for every $0.30".
 */
export function rateLine(centsPerPoint: number | null, currency: string): string {
  if (centsPerPoint === null) return tStaff('rewardsPage.noRate');
  const whole = 100 % centsPerPoint === 0;
  return tStaffPlural('rewardsPage.rate', whole ? 100 / centsPerPoint : 1, {
    amount: formatMoney(whole ? 100 : centsPerPoint, currency, true),
  });
}

/** What a guest spends to have this many points, "$100"; null when the restaurant gives none. */
export function spendFor(
  points: number,
  centsPerPoint: number | null,
  currency: string,
): string | null {
  return centsPerPoint === null ? null : formatMoney(points * centsPerPoint, currency, true);
}

/** "Use within 30 days", then each rule the reward has. */
export function pointsRewardRules(reward: PointsReward, currency: string): string[] {
  const { min_spend_cents: minSpend, valid_days: validDays, valid_time: validTime } = reward;
  return [
    tStaffPlural('rewardsPage.list.useWithin', reward.expiry_days),
    ...(minSpend === null || minSpend === 0
      ? []
      : [tStaff('rewardsPage.list.minSpend', { amount: formatMoney(minSpend, currency, true) })]),
    ...(reward.dine_in_only ? [tStaff('rewardsPage.form.dineIn')] : []),
    ...whenLines({ validDays, validTime }),
  ];
}

/** "Mon": a day's short name. 0 is Sunday. */
export function shortWeekday(day: number): string {
  // 4 January 2026 was a Sunday.
  return new Intl.DateTimeFormat(DINER_LOCALE, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 4 + day, 12)),
  );
}
