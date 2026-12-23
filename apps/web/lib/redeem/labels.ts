import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { localMoment } from '@tekmadev/abar-shared/rules';
import type { RedemptionActivity, StaffReward } from '@tekmadev/abar-shared/schemas';

import { DINER_LOCALE, timeOfDay } from '@/lib/restaurants/labels';
import { rewardDate } from '@/lib/welcome/labels';

/** The words of staff redeem: times in the restaurant's time zone, and the guest's visits. */

/** "8:14 p.m." */
export function clockTime(iso: string, timeZone: string): string {
  return timeOfDay(localMoment(new Date(iso), timeZone).minutes);
}

/** "Dec. 9", with the year when it is not this one ("Dec. 9, 2025"). */
export function shortDate(iso: string, timeZone: string, now: Date): string {
  const date = new Date(iso);
  const thisYear =
    localMoment(date, timeZone).date.slice(0, 4) === localMoment(now, timeZone).date.slice(0, 4);
  return new Intl.DateTimeFormat(DINER_LOCALE, {
    month: 'short',
    day: 'numeric',
    ...(thisYear ? {} : { year: 'numeric' }),
    timeZone,
  }).format(date);
}

/** "today at 8:14 p.m.", or "on December 9, 2026 at 8:14 p.m." */
export function redeemedWhen(iso: string, timeZone: string, now: Date): string {
  const date = new Date(iso);
  const time = clockTime(iso, timeZone);
  return localMoment(date, timeZone).date === localMoment(now, timeZone).date
    ? tStaff('redeem.refused.already_redeemed.today', { time })
    : tStaff('redeem.refused.already_redeemed.onDate', { date: rewardDate(iso, timeZone), time });
}

/** "First visit", or "Visit 3 · joined Dec. 9". */
export function guestLine(
  guest: { visit_number: number; joined_at: string | null },
  timeZone: string,
  now: Date,
): string {
  if (guest.visit_number === 1 || guest.joined_at === null)
    return tStaff('redeem.verify.guest.firstVisit');
  return [
    tStaff('redeem.verify.guest.visit', { number: guest.visit_number }),
    tStaff('redeem.verify.guest.joined', { date: shortDate(guest.joined_at, timeZone, now) }),
  ].join(' · ');
}

/** "640 points", or "640 points taken back" once undone: what a bill gave. */
export function billPointsLabel(item: RedemptionActivity): string {
  return tStaffPlural(
    item.result === 'points_undone'
      ? 'staffPage.activity.pointsUndone'
      : 'staffPage.activity.points',
    item.points ?? 0,
  );
}

/** How something at the counter ended: it went through, staff took it back, or it was refused. */
export type ActivityOutcome = 'done' | 'undone' | 'refused';

export function activityOutcome({ result }: RedemptionActivity): ActivityOutcome {
  if (result === 'redeemed' || result === 'points') return 'done';
  return result === 'points_undone' ? 'undone' : 'refused';
}

/** A row of the "Today" list: the guest, then what they got or, when it was refused, why not. */
export function activityRow(item: RedemptionActivity): { title: string; detail: string } {
  if (item.result === 'points' || item.result === 'points_undone') {
    const points = billPointsLabel(item);
    return { title: item.guest_first_name ?? points, detail: points };
  }
  const outcome = tStaff(`redeem.outcome.${item.result}`);
  return {
    title: item.guest_first_name ?? outcome,
    detail: item.result === 'redeemed' ? (item.reward ?? outcome) : outcome,
  };
}

/**
 * What staff hand over, then where the reward comes from. A gift says what it is in its
 * description ("A free tiramisu") and where it is from in its title; a
 * reward bought with points is its title, and its description only adds to it. Words that would
 * only say it again are null.
 */
export function rewardWords(reward: Pick<StaffReward, 'title' | 'description' | 'points_spent'>): {
  what: string;
  from: string | null;
  more: string | null;
} {
  const same = reward.description === reward.title;
  if (reward.points_spent === null) {
    return { what: reward.description, from: same ? null : reward.title, more: null };
  }
  return {
    what: reward.title,
    from: tStaffPlural('redeem.verify.paidWith', reward.points_spent),
    more: same || reward.description === '' ? null : reward.description,
  };
}
