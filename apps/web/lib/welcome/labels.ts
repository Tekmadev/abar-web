import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { rewardRulesFromOffer, weekdayName } from '@tekmadev/abar-shared/rules';
import type { MyReward, RewardRules, WelcomeOffer } from '@tekmadev/abar-shared/schemas';

import { DINER_LOCALE, formatMoney, timeOfDay } from '@/lib/restaurants/labels';

/**
 * The words of a welcome gift on the web: its conditions (from the offer before claiming, from
 * the reward's own copy of the rules after) and its dates.
 */

/**
 * What a reward is, then what to add. A gift is what its description says ("A free tiramisu"), and
 * its title is only where it is from ("Welcome to Bella Casa"); a reward bought with points is its
 * title. When both say the same, there is nothing to add. The staff's screens say it the same way
 * (`rewardWords`).
 */
export function rewardNames(
  reward: Pick<MyReward, 'title' | 'reward_description' | 'points_spent'>,
): { what: string; more: string } {
  const { title, reward_description: description } = reward;
  if (description === title) return { what: title, more: '' };
  const bought = (reward.points_spent ?? null) !== null;
  return bought || description === ''
    ? { what: title, more: description }
    : { what: description, more: title };
}

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** "Monday, Tuesday and Wednesday": every day in a list, in week order (Sunday first). */
function dayList(days: readonly number[]): string {
  const names = [...days].sort((a, b) => a - b).map((day) => weekdayName(day, DINER_LOCALE));
  return new Intl.ListFormat(DINER_LOCALE, { style: 'long', type: 'conjunction' }).format(names);
}

/** One line per condition a reward has, in the order a diner checks them; none for none. */
export function rulesLines(rules: RewardRules, currency: string): string[] {
  const lines: string[] = [];
  if (rules.minSpendCents !== null && rules.minSpendCents > 0) {
    lines.push(
      t('reward.rules.minSpend', { amount: formatMoney(rules.minSpendCents, currency, true) }),
    );
  }
  if (rules.dineInOnly) lines.push(t('reward.rules.dineIn'));
  return [...lines, ...whenLines(rules)];
}

/** When a reward can be used: "On Monday and Tuesday", "From 5 p.m. to 9 p.m."; none for always. */
export function whenLines(rules: Pick<RewardRules, 'validDays' | 'validTime'>): string[] {
  const lines: string[] = [];
  if (rules.validDays !== null && rules.validDays.length > 0 && rules.validDays.length < 7) {
    lines.push(t('reward.rules.days', { days: dayList(rules.validDays) }));
  }
  if (rules.validTime !== null) {
    lines.push(
      t('reward.rules.hours', {
        start: timeOfDay(minutesOf(rules.validTime.start)),
        end: timeOfDay(minutesOf(rules.validTime.end)),
      }),
    );
  }
  return lines;
}

/** The conditions of a restaurant's welcome offer, as its reward will have them. */
export function offerRulesLines(offer: WelcomeOffer, currency: string): string[] {
  return rulesLines(rewardRulesFromOffer({ kind: 'welcome', ...offer }), currency);
}

/** "December 29, 2026" in the restaurant's time zone. */
export function rewardDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat(DINER_LOCALE, { dateStyle: 'long', timeZone }).format(
    new Date(iso),
  );
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** "14 days left", then "5 hours left" on the last day; null once it has expired. */
export function timeLeft(expiresAt: string, now: Date): string | null {
  const left = Date.parse(expiresAt) - now.getTime();
  if (left <= 0) return null;
  if (left > DAY_MS) return tPlural('countdown.daysLeft', Math.ceil(left / DAY_MS));
  return tPlural('countdown.hoursLeft', Math.max(1, Math.ceil(left / HOUR_MS)));
}
