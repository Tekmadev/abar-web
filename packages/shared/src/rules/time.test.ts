import { describe, expect, it } from 'vitest';

import { isOpenAt } from './hours';
import { isInWeeklyWindow, type LocalMoment, localMoment, minutesOfDay } from './time';

const at = (day: number, time: string): LocalMoment => ({
  day,
  minutes: minutesOfDay(time),
  date: '2026-12-11',
});

describe('localMoment', () => {
  it('reads the local day, time and date', () => {
    // Friday 11 December 2026, noon in Toronto (UTC-5).
    expect(localMoment(new Date('2026-12-11T17:00:00Z'), 'America/Toronto')).toEqual({
      day: 5,
      minutes: 12 * 60,
      date: '2026-12-11',
    });
  });

  it('crosses midnight into the previous local day', () => {
    expect(localMoment(new Date('2026-12-11T03:30:00Z'), 'America/Halifax')).toEqual({
      day: 4,
      minutes: 23 * 60 + 30,
      date: '2026-12-10',
    });
  });

  it('follows daylight saving time', () => {
    // Clocks went from 02:00 to 03:00 on Sunday 8 March 2026 in Toronto.
    expect(localMoment(new Date('2026-03-08T07:30:00Z'), 'America/Toronto').minutes).toBe(
      3 * 60 + 30,
    );
    expect(localMoment(new Date('2026-03-08T06:30:00Z'), 'America/Toronto').minutes).toBe(60 + 30);
  });

  it('shows midnight as 0, not 24', () => {
    expect(localMoment(new Date('2026-12-12T05:00:00Z'), 'America/Toronto').minutes).toBe(0);
  });

  it('throws on an unknown time zone', () => {
    expect(() => localMoment(new Date(), 'Mars/Olympus')).toThrow(RangeError);
  });
});

describe('minutesOfDay', () => {
  it('reads HH:MM and ignores seconds', () => {
    expect(minutesOfDay('00:00')).toBe(0);
    expect(minutesOfDay('09:30')).toBe(570);
    expect(minutesOfDay('23:59:59')).toBe(1439);
  });

  it('throws on anything else', () => {
    expect(() => minutesOfDay('24:00')).toThrow(/Not a time of day/);
    expect(() => minutesOfDay('9:30')).toThrow();
  });
});

describe('isInWeeklyWindow', () => {
  it('a daytime window includes its start and excludes its end', () => {
    expect(isInWeeklyWindow(at(2, '11:30'), [2, 3], '11:30', '15:00')).toBe(true);
    expect(isInWeeklyWindow(at(2, '14:59'), [2, 3], '11:30', '15:00')).toBe(true);
    expect(isInWeeklyWindow(at(2, '15:00'), [2, 3], '11:30', '15:00')).toBe(false);
    expect(isInWeeklyWindow(at(4, '12:00'), [2, 3], '11:30', '15:00')).toBe(false);
  });

  it('null days means every day', () => {
    expect(isInWeeklyWindow(at(0, '12:00'), null, '11:00', '13:00')).toBe(true);
  });

  it('a window past midnight belongs to the day it opened', () => {
    // Friday and Saturday, 22:00 to 01:00.
    expect(isInWeeklyWindow(at(5, '23:00'), [5, 6], '22:00', '01:00')).toBe(true);
    expect(isInWeeklyWindow(at(6, '00:30'), [5, 6], '22:00', '01:00')).toBe(true);
    expect(isInWeeklyWindow(at(0, '00:30'), [5, 6], '22:00', '01:00')).toBe(true);
    expect(isInWeeklyWindow(at(1, '00:30'), [5, 6], '22:00', '01:00')).toBe(false);
    expect(isInWeeklyWindow(at(5, '00:30'), [5, 6], '22:00', '01:00')).toBe(false);
    expect(isInWeeklyWindow(at(6, '01:00'), [5, 6], '22:00', '01:00')).toBe(false);
  });
});

describe('isOpenAt', () => {
  const hours = [
    { day: 2, open: '11:30', close: '22:00' },
    { day: 5, open: '17:00', close: '01:00' },
  ];

  it('is open inside a period, including past midnight', () => {
    expect(isOpenAt(hours, at(2, '12:00'))).toBe(true);
    expect(isOpenAt(hours, at(6, '00:15'))).toBe(true);
  });

  it('is closed outside every period and when there are no hours', () => {
    expect(isOpenAt(hours, at(2, '22:00'))).toBe(false);
    expect(isOpenAt(hours, at(3, '12:00'))).toBe(false);
    expect(isOpenAt([], at(2, '12:00'))).toBe(false);
  });
});
