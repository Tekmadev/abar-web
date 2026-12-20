import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import {
  NUMBERS_DAYS,
  type NumbersDays,
  type PeriodNumbers,
  type RestaurantNumbers,
} from '@tekmadev/abar-shared/schemas';

import { DINER_LOCALE, formatMoney } from '@/lib/restaurants/labels';

/**
 * What the dashboard's home page (C3) makes of a restaurant's numbers: which ones to show and how
 * they read, what they are compared with, and the one thing worth doing next.
 */

/** The days an address asks for (`?days=30`), or a week. */
export const daysFrom = (wanted: string | string[] | undefined): NumbersDays =>
  NUMBERS_DAYS.find((days) => String(days) === wanted) ?? NUMBERS_DAYS[0];

const dayFormat = new Intl.DateTimeFormat(DINER_LOCALE, {
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});
/** "December 14", of a day that is already the restaurant's own. */
const dayText = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

/** The day so many days before another, as the database writes it. */
function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/** Whether the restaurant was open through all the days before, so that they say something. */
export const canCompare = ({ opened_on, from, days }: RestaurantNumbers): boolean =>
  opened_on === null || opened_on <= daysBefore(from, days);

/** Which days these are, and what they are next to. */
export function daysText(numbers: RestaurantNumbers): string {
  const { opened_on, days } = numbers;
  const from = dayText(numbers.from);
  const to = dayText(numbers.to);
  if (opened_on === null || canCompare(numbers)) {
    return tStaff('homePage.compared', { from, to, days });
  }
  const opened = dayText(opened_on);
  return opened_on >= numbers.from
    ? tStaff('homePage.since', { opened })
    : tStaff('homePage.opened', { from, to, opened });
}

/** Open, and nobody came by yet. */
export const isQuiet = ({ now, before, next }: RestaurantNumbers): boolean =>
  !next.scanned &&
  next.waiting === 0 &&
  [now, before].every((period) =>
    Object.values(period).every((value) => value === 0 || value === null),
  );

/** One number, as the page shows it. */
export interface Figure {
  key: string;
  label: string;
  value: string;
  /** What it is made of, in a few words. */
  note?: string;
  change?: { way: 'up' | 'down' | 'same'; text: string };
}
export interface FigureGroup {
  key: 'guests' | 'rewards' | 'orders';
  title: string;
  figures: Figure[];
}

const countFormat = new Intl.NumberFormat(DINER_LOCALE);
const countText = (count: number) => countFormat.format(count);
const shareText = (share: number) => `${countText(share)}%`;
const starsText = (stars: number) => stars.toFixed(1);

/** How many of the guests who were here had been before, in whole percents. Null for nobody. */
const shareBack = ({ returning, visitors }: PeriodNumbers) =>
  visitors === 0 ? null : Math.round((returning / visitors) * 100);

/** A number against the one before it. Nothing to say when either is missing. */
function change(
  now: number | null,
  before: number | null,
  text: (value: number) => string,
): Figure['change'] {
  if (now === null || before === null) return undefined;
  if (now === before) return { way: 'same', text: tStaff('homePage.change.same') };
  const way = now > before ? 'up' : 'down';
  return { way, text: tStaff(`homePage.change.${way}`, { before: text(before) }) };
}

/** The numbers, in the order they happen: guests come, get a reward, and order. */
export function figureGroups(numbers: RestaurantNumbers): FigureGroup[] {
  const { now, before, next, currency } = numbers;
  const compare = canCompare(numbers);
  const against = (
    of: (period: PeriodNumbers) => number | null,
    text: (value: number) => string = countText,
  ) => (compare ? change(of(now), of(before), text) : undefined);
  const counted = (
    key: string,
    label: string,
    of: (period: PeriodNumbers) => number,
    text: (value: number) => string = countText,
  ): Figure => ({ key, label, value: text(of(now)), change: against(of, text) });
  const money = (cents: number) => formatMoney(cents, currency);
  const back = shareBack(now);

  return [
    {
      key: 'guests',
      title: tStaff('homePage.guests.title'),
      figures: [
        counted('scans', tStaff('homePage.guests.scans'), (period) => period.scans),
        counted('joined', tStaff('homePage.guests.joined'), (period) => period.new_guests),
        {
          key: 'returned',
          label: tStaff('homePage.guests.returned'),
          value: back === null ? '–' : shareText(back),
          note:
            back === null
              ? tStaff('homePage.guests.noVisits')
              : tStaffPlural('homePage.guests.returnedOf', now.visitors, {
                  returned: countText(now.returning),
                }),
          change: against(shareBack, shareText),
        },
      ],
    },
    {
      key: 'rewards',
      title: tStaff('homePage.rewards.title'),
      figures: [
        counted('claimed', tStaff('homePage.rewards.claimed'), (period) => period.rewards_claimed),
        counted('used', tStaff('homePage.rewards.used'), (period) => period.rewards_redeemed),
        {
          key: 'waiting',
          label: tStaff('homePage.rewards.waiting'),
          value: countText(next.waiting),
          note: tStaff('homePage.rewards.today'),
        },
      ],
    },
    {
      key: 'orders',
      title: tStaff('homePage.orders.title'),
      figures: [
        counted('orders', tStaff('homePage.orders.count'), (period) => period.orders),
        {
          ...counted('total', tStaff('homePage.orders.total'), (p) => p.order_cents, money),
          note: tStaff('homePage.orders.beforeTax'),
        },
        // Nobody has rated anything before ratings are asked for: no empty place for them.
        ...(now.stars === null
          ? []
          : [
              {
                key: 'rating',
                label: tStaff('homePage.orders.rating'),
                value: starsText(now.stars),
                note: tStaffPlural('homePage.orders.ratings', now.ratings),
                change: against((period) => period.stars, starsText),
              },
            ]),
      ],
    },
  ];
}

/** The one thing worth doing next. */
export type NextStep = 'paused' | 'codes' | 'staff' | 'scanned' | 'gift' | 'rewards' | 'waiting';

/** The first thing that is missing, then the rewards that wait; null when there is nothing. */
export function nextStep({ status, next }: RestaurantNumbers): NextStep | null {
  if (status === 'paused') return 'paused';
  if (!next.codes) return 'codes';
  if (!next.staff) return 'staff';
  if (!next.scanned) return 'scanned';
  if (!next.gift) return 'gift';
  if (!next.rewards) return 'rewards';
  return next.waiting > 0 ? 'waiting' : null;
}
