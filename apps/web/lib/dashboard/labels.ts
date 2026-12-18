import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { localMoment } from '@tekmadev/abar-shared/rules';
import type { RedemptionActivity } from '@tekmadev/abar-shared/schemas';

import { billPointsLabel, clockTime, shortDate } from '@/lib/redeem/labels';
import { formatMoney } from '@/lib/restaurants/labels';

/** "Today, 8:14 p.m.", or "Dec. 9": when something last happened, in the restaurant's time. */
export function dayOrTime(iso: string, timeZone: string, now: Date): string {
  return localMoment(new Date(iso), timeZone).date === localMoment(now, timeZone).date
    ? tStaff('staffPage.list.today', { time: clockTime(iso, timeZone) })
    : shortDate(iso, timeZone, now);
}

/** The activity list by day, newest first: "Today", then "Dec. 9". */
export function activityDays(
  items: readonly RedemptionActivity[],
  timeZone: string,
  now: Date,
): { date: string; label: string; items: RedemptionActivity[] }[] {
  const today = localMoment(now, timeZone).date;
  const days: { date: string; label: string; items: RedemptionActivity[] }[] = [];
  for (const item of items) {
    const { date } = localMoment(new Date(item.at), timeZone);
    const last = days.at(-1);
    if (last?.date === date) {
      last.items.push(item);
      continue;
    }
    const label = date === today ? tStaff('redeem.today.title') : shortDate(item.at, timeZone, now);
    days.push({ date, label, items: [item] });
  }
  return days;
}

/**
 * A line of the activity: what was given, or why a code was refused, then who and for whom. A bill
 * says its amount, so an owner can check it against the till. The code shows when no guest's name
 * says whose it was. A wrong PIN says only on which screen, because nobody knows who typed it.
 */
export function activityLine(item: RedemptionActivity): { title: string; detail: string } {
  const outcome = tStaff(`redeem.outcome.${item.result}`);
  const bill = item.result === 'points' || item.result === 'points_undone';
  const done = item.result === 'redeemed';
  const who = bill
    ? 'staffPage.activity.givenBy'
    : done
      ? 'staffPage.activity.redeemedBy'
      : 'staffPage.activity.triedBy';
  const parts = [
    item.amount_cents === null || item.currency === null
      ? null
      : tStaff('staffPage.activity.bill', {
          amount: formatMoney(item.amount_cents, item.currency),
        }),
    item.staff_name === null ? null : tStaff(who, { name: item.staff_name }),
    item.guest_first_name !== null
      ? tStaff('staffPage.activity.forGuest', { name: item.guest_first_name })
      : item.code !== null
        ? tStaff('staffPage.activity.code', { code: item.code })
        : null,
    item.staff_name !== null || item.screen === null
      ? null
      : tStaff('staffPage.activity.onScreen', { screen: item.screen }),
  ];
  return {
    title: bill ? billPointsLabel(item) : done ? (item.reward ?? outcome) : outcome,
    // The space before a dot does not break, so no line starts with one, and the last word keeps
    // the one before it: "For" never ends a line without the name.
    detail: parts
      .filter((part) => part !== null)
      .map((part) => part.replace(/ (\S+)$/, '\u00a0$1'))
      .join('\u00a0· '),
  };
}
