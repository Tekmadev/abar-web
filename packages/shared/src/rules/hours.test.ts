import { describe, expect, it } from 'vitest';

import type { OpeningHours } from '../schemas';
import { formatTimeOfDay, openingStatus, weekdayName } from './hours';

const SUNDAY = 0;
const MONDAY = 1;
const TUESDAY = 2;
const FRIDAY = 5;
const SATURDAY = 6;

function at(day: number, time: string) {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return { day, minutes: hours * 60 + minutes, date: '2026-12-14' };
}

function minutes(time: string): number {
  const [hours = 0, mins = 0] = time.split(':').map(Number);
  return hours * 60 + mins;
}

/** Tuesday to Saturday, lunch and dinner; Friday and Saturday dinner runs past midnight. */
const HOURS: OpeningHours = [TUESDAY, 3, 4, FRIDAY, SATURDAY].flatMap((day) => [
  { day, open: '11:00', close: '15:00' },
  { day, open: '17:00', close: day === FRIDAY || day === SATURDAY ? '01:00' : '22:00' },
]);

describe('openingStatus', () => {
  it('says when an open restaurant closes', () => {
    expect(openingStatus(HOURS, at(TUESDAY, '12:30'))).toEqual({
      kind: 'open',
      closes: minutes('15:00'),
    });
    expect(openingStatus(HOURS, at(TUESDAY, '21:59'))).toEqual({
      kind: 'open',
      closes: minutes('22:00'),
    });
  });

  it('runs a late period past midnight into the next day', () => {
    expect(openingStatus(HOURS, at(FRIDAY, '23:00'))).toEqual({
      kind: 'open',
      closes: minutes('01:00'),
    });
    // Saturday 00:30 is still Friday night.
    expect(openingStatus(HOURS, at(SATURDAY, '00:30'))).toEqual({
      kind: 'open',
      closes: minutes('01:00'),
    });
    // Saturday night runs into Sunday, across the end of the week.
    expect(openingStatus(HOURS, at(SUNDAY, '00:59'))).toEqual({
      kind: 'open',
      closes: minutes('01:00'),
    });
  });

  it('says when a closed restaurant opens again, today or on a later day', () => {
    expect(openingStatus(HOURS, at(TUESDAY, '15:00'))).toEqual({
      kind: 'opensToday',
      opens: minutes('17:00'),
    });
    expect(openingStatus(HOURS, at(TUESDAY, '09:00'))).toEqual({
      kind: 'opensToday',
      opens: minutes('11:00'),
    });
    expect(openingStatus(HOURS, at(SUNDAY, '01:00'))).toEqual({
      kind: 'opensOn',
      day: TUESDAY,
      opens: minutes('11:00'),
    });
    expect(openingStatus(HOURS, at(MONDAY, '12:00'))).toEqual({
      kind: 'opensOn',
      day: TUESDAY,
      opens: minutes('11:00'),
    });
  });

  it('treats back-to-back periods as one', () => {
    const hours: OpeningHours = [
      { day: MONDAY, open: '11:00', close: '15:00' },
      { day: MONDAY, open: '15:00', close: '22:00' },
    ];
    expect(openingStatus(hours, at(MONDAY, '12:00'))).toEqual({
      kind: 'open',
      closes: minutes('22:00'),
    });
  });

  it('knows a restaurant open around the clock, or with no hours entered', () => {
    const allDay: OpeningHours = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      open: '00:00',
      close: '00:00',
    }));
    expect(openingStatus(allDay, at(TUESDAY, '03:00'))).toEqual({ kind: 'alwaysOpen' });
    expect(openingStatus([], at(TUESDAY, '03:00'))).toEqual({ kind: 'noHours' });
  });

  it('waits a whole week for a restaurant open one day that has closed today', () => {
    const hours: OpeningHours = [{ day: MONDAY, open: '11:00', close: '14:00' }];
    expect(openingStatus(hours, at(MONDAY, '15:00'))).toEqual({
      kind: 'opensOn',
      day: MONDAY,
      opens: minutes('11:00'),
    });
  });
});

/** Intl may put a narrow no-break space before AM and PM. */
function plain(text: string): string {
  return text.replace(/\s/g, ' ');
}

describe('formatting', () => {
  it('writes times without :00 on the hour', () => {
    expect(plain(formatTimeOfDay(minutes('22:00'), 'en'))).toBe('10 PM');
    expect(plain(formatTimeOfDay(minutes('22:30'), 'en'))).toBe('10:30 PM');
    expect(plain(formatTimeOfDay(minutes('00:00'), 'en'))).toBe('12 AM');
  });

  it('names the day', () => {
    expect(weekdayName(SUNDAY, 'en')).toBe('Sunday');
    expect(weekdayName(TUESDAY, 'en')).toBe('Tuesday');
  });
});
