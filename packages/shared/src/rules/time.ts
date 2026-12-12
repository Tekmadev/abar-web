/**
 * Local time in a restaurant's time zone, without a date library. Uses `Intl`, which Node,
 * Deno, browsers and Hermes (React Native) all provide.
 */

export interface LocalMoment {
  /** 0 is Sunday. */
  readonly day: number;
  /** Minutes since local midnight, 0 to 1439. */
  readonly minutes: number;
  /** The local calendar date, `YYYY-MM-DD`. */
  readonly date: string;
}

const WEEKDAYS: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    // Throws a RangeError for an unknown time zone, which is what we want.
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The day of week, time of day and date at `instant` in `timeZone`. */
export function localMoment(instant: Date, timeZone: string): LocalMoment {
  const parts: Record<string, string> = {};
  for (const part of formatterFor(timeZone).formatToParts(instant)) {
    parts[part.type] = part.value;
  }
  const day = WEEKDAYS[parts.weekday ?? ''];
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  if (day === undefined || !Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw new Error(`Could not read the local time in ${timeZone}.`);
  }
  return {
    day,
    minutes: (hour % 24) * 60 + minute,
    date: `${parts.year ?? ''}-${parts.month ?? ''}-${parts.day ?? ''}`,
  };
}

/** `HH:MM` or `HH:MM:SS` to minutes since midnight. Seconds are ignored. */
export function minutesOfDay(time: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(time);
  if (match === null) throw new Error(`Not a time of day: ${JSON.stringify(time)}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Whether `moment` falls in a window that opens at `start` on any of `days` (all days when
 * null) and closes at `end`. An `end` at or before `start` closes the next day, so a Friday
 * 22:00 to 01:00 window still holds at 00:30 on Saturday.
 */
export function isInWeeklyWindow(
  moment: LocalMoment,
  days: readonly number[] | null,
  start: string,
  end: string,
): boolean {
  const open = minutesOfDay(start);
  const close = minutesOfDay(end);
  const onDay = (day: number) => days === null || days.includes(day);
  if (open < close) {
    return onDay(moment.day) && moment.minutes >= open && moment.minutes < close;
  }
  const yesterday = (moment.day + 6) % 7;
  return (
    (onDay(moment.day) && moment.minutes >= open) || (onDay(yesterday) && moment.minutes < close)
  );
}
