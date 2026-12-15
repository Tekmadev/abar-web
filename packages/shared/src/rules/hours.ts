import type { OpeningHours } from '../schemas/restaurant';
import { isInWeeklyWindow, type LocalMoment, minutesOfDay } from './time';

/** Whether a restaurant with these opening hours is open at `moment` (its local time). */
export function isOpenAt(hours: OpeningHours, moment: LocalMoment): boolean {
  return hours.some((period) => isInWeeklyWindow(moment, [period.day], period.open, period.close));
}

/**
 * Where a restaurant stands against its opening hours, for the line under its name
 * ("Open until 10 PM", "Closed now · Opens Tuesday at 11 AM"). Times are minutes since
 * midnight in the restaurant's own time zone.
 *
 * - `open`: open now, until `closes` (back-to-back periods count as one).
 * - `opensToday`: closed now, opens again later today.
 * - `opensOn`: closed now, opens next on `day` (0 is Sunday).
 * - `alwaysOpen`: open around the clock, every day.
 * - `noHours`: the restaurant has not entered its hours.
 */
export type OpeningStatus =
  | { readonly kind: 'open'; readonly closes: number }
  | { readonly kind: 'opensToday'; readonly opens: number }
  | { readonly kind: 'opensOn'; readonly day: number; readonly opens: number }
  | { readonly kind: 'alwaysOpen' }
  | { readonly kind: 'noHours' };

const DAY = 24 * 60;
const WEEK = 7 * DAY;

interface Window {
  /** Minutes since Sunday 00:00. */
  readonly start: number;
  /** After `start`; past the end of the week for a Saturday night period. */
  readonly end: number;
}

function windowsOf(hours: OpeningHours): Window[] {
  return hours.map((period) => {
    const start = period.day * DAY + minutesOfDay(period.open);
    const end = period.day * DAY + minutesOfDay(period.close);
    // A close at or before the open is after midnight, as in the shared `isOpenAt`.
    return { start, end: end <= start ? end + DAY : end };
  });
}

/** The window open at `instant` (minutes since Sunday 00:00), and how long it stays open. */
function openWindowAt(windows: readonly Window[], instant: number): number | undefined {
  for (const window of windows) {
    for (const at of [instant, instant + WEEK]) {
      if (at >= window.start && at < window.end) return window.end - at;
    }
  }
  return undefined;
}

export function openingStatus(hours: OpeningHours, moment: LocalMoment): OpeningStatus {
  if (hours.length === 0) return { kind: 'noHours' };
  const windows = windowsOf(hours);
  const now = moment.day * DAY + moment.minutes;

  let openFor = openWindowAt(windows, now);
  if (openFor !== undefined) {
    // Follow periods that start as the last one ends (lunch, then dinner).
    for (let step = 0; step < windows.length && openFor < WEEK; step += 1) {
      const more = openWindowAt(windows, (now + openFor) % WEEK);
      if (more === undefined) break;
      openFor += more;
    }
    if (openFor >= WEEK) return { kind: 'alwaysOpen' };
    return { kind: 'open', closes: (now + openFor) % DAY };
  }

  const wait = Math.min(...windows.map((window) => (window.start - now + WEEK) % WEEK));
  const opensAt = (now + wait) % WEEK;
  const day = Math.floor(opensAt / DAY);
  const opens = opensAt % DAY;
  return day === moment.day && wait < DAY
    ? { kind: 'opensToday', opens }
    : { kind: 'opensOn', day, opens };
}

/** "10 PM" or "10:30 PM" in `locale`: a time of day, without seconds. */
export function formatTimeOfDay(minutes: number, locale: string): string {
  const at = new Date(Date.UTC(2026, 0, 4, Math.floor(minutes / 60), minutes % 60));
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    ...(minutes % 60 === 0 ? {} : { minute: '2-digit' }),
    timeZone: 'UTC',
  }).format(at);
}

/** The day's name in `locale` ("Tuesday"). 0 is Sunday. */
export function weekdayName(day: number, locale: string): string {
  // 4 January 2026 was a Sunday.
  const at = new Date(Date.UTC(2026, 0, 4 + day, 12));
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(at);
}
