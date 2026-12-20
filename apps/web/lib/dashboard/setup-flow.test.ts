import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { describe, expect, it } from 'vitest';

import { fakeSetup, fakeSetupWithDetails } from '@/test/setup-fixture';

import {
  addPeriod,
  canAddPeriod,
  checkBasics,
  closesNextDay,
  colorCode,
  copyToAll,
  type DayHours,
  ratioText,
  removePeriod,
  sameTheme,
  setDayOpen,
  setPeriod,
  setupStep,
  swatchesFor,
  tidyPostalCode,
  type TypedBasics,
  typedBasics,
  weekOf,
} from './setup-flow';

const RED = '#8C1C2B';
const THEME = { colors: defaultTheme, source: 'owner_pick' as const };
const periodsOf = (week: readonly DayHours[], day: number) =>
  week.find((each) => each.day === day)?.periods;

describe('setupStep', () => {
  it('starts with the restaurant itself', () => {
    expect(setupStep(undefined, null)).toBe('basics');
    expect(setupStep('brand', null)).toBe('basics');
  });

  it('goes on where the owner stopped', () => {
    expect(setupStep(undefined, fakeSetup())).toBe('basics');
    expect(setupStep(undefined, fakeSetupWithDetails({ hours: [] }))).toBe('basics');
    expect(setupStep(undefined, fakeSetupWithDetails())).toBe('brand');
    expect(setupStep(undefined, fakeSetupWithDetails({ theme: THEME }))).toBe('menu');
  });

  it('opens the step the address asks for, but none that is not built', () => {
    expect(setupStep('basics', fakeSetupWithDetails({ theme: THEME }))).toBe('basics');
    expect(setupStep('brand', fakeSetup())).toBe('brand');
    expect(setupStep('offer', fakeSetup())).toBe('basics');
    expect(setupStep('somewhere', fakeSetup())).toBe('basics');
  });
});

describe('opening hours', () => {
  it('lists the week from Monday, with each day in the order of the day', () => {
    const week = weekOf([
      { day: 0, open: '17:00:00', close: '22:00:00' },
      { day: 0, open: '11:00:00', close: '14:00:00' },
    ]);
    expect(week.map(({ day }) => day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(periodsOf(week, 0)).toEqual([
      { open: '11:00', close: '14:00' },
      { open: '17:00', close: '22:00' },
    ]);
    expect(periodsOf(week, 1)).toEqual([]);
  });

  it('starts an opened day with the hours of the open day before it', () => {
    let week = setDayOpen(weekOf([]), 2, true);
    expect(periodsOf(week, 2)).toEqual([{ open: '11:00', close: '22:00' }]);
    week = setPeriod(week, 2, 0, { open: '09:00', close: '15:00' });
    week = setDayOpen(week, 4, true);
    expect(periodsOf(week, 4)).toEqual([{ open: '09:00', close: '15:00' }]);
    // Nothing is open before Monday: the first open day will do.
    expect(periodsOf(setDayOpen(week, 1, true), 1)).toEqual([{ open: '09:00', close: '15:00' }]);
    expect(periodsOf(setDayOpen(week, 2, false), 2)).toEqual([]);
  });

  it('adds and removes a second and third period, and no fourth', () => {
    let week = setDayOpen(weekOf([]), 2, true);
    const day = () => week.find((each) => each.day === 2) ?? { day: 2, periods: [] };
    expect(canAddPeriod({ day: 3, periods: [] })).toBe(false);
    week = addPeriod(week, 2);
    expect(day().periods.at(-1)).toEqual({ open: '', close: '' });
    week = addPeriod(week, 2);
    expect(day().periods).toHaveLength(3);
    expect(canAddPeriod(day())).toBe(false);
    week = removePeriod(week, 2, 1);
    expect(day().periods).toHaveLength(2);
    expect(canAddPeriod(day())).toBe(true);
  });

  it("puts one day's hours on every day", () => {
    const week = copyToAll(weekOf([{ day: 2, open: '09:00', close: '15:00' }]), 2);
    expect(week.every(({ periods }) => periods[0]?.open === '09:00')).toBe(true);
  });

  it('says when a day closes after midnight', () => {
    expect(closesNextDay({ open: '17:00', close: '01:00' })).toBe(true);
    expect(closesNextDay({ open: '11:00', close: '22:00' })).toBe(false);
    expect(closesNextDay({ open: '17:00', close: '' })).toBe(false);
  });
});

const TYPED: TypedBasics = {
  ...typedBasics(null),
  name: '  Bella   Casa ',
  cuisine: ' Italian ',
  phone: '4165550123',
  address: '12 Example Street',
  city: 'Toronto',
  region: 'ON',
  postalCode: 'm5v0a1',
  week: setDayOpen(weekOf([]), 2, true),
  googleLink: 'g.page/r/example/review',
};
const problems = (change: Partial<TypedBasics>, whole = true) =>
  checkBasics({ ...TYPED, ...change }, { whole }).problems;

describe('checkBasics', () => {
  it('tidies what was typed into what is saved', () => {
    expect(checkBasics(TYPED, { whole: true })).toEqual({
      problems: [],
      basics: {
        name: 'Bella Casa',
        cuisine: 'Italian',
        phone: '+14165550123',
        address_line1: '12 Example Street',
        city: 'Toronto',
        region: 'ON',
        postal_code: 'M5V 0A1',
        timezone: 'America/Toronto',
        hours: [{ day: 2, open: '11:00', close: '22:00' }],
        google_review_url: 'https://g.page/r/example/review',
      },
    });
  });

  it('is the same form again after it was saved', () => {
    const { basics } = checkBasics(TYPED, { whole: true });
    expect(checkBasics(typedBasics(fakeSetup(basics)), { whole: true })).toEqual({
      problems: [],
      basics,
    });
  });

  it('needs the place and the hours to go on, and only a name to come back later', () => {
    const empty = { ...typedBasics(null), name: 'Bella Casa' };
    expect(checkBasics(empty, { whole: true }).problems).toEqual([
      { field: 'city' },
      { field: 'region' },
      { field: 'hoursNone' },
    ]);
    expect(checkBasics(empty, { whole: false }).problems).toEqual([]);
    expect(problems({ name: ' ' }, false)).toEqual([{ field: 'name' }]);
    expect(problems({ name: 'A'.repeat(121) })).toEqual([{ field: 'name' }]);
  });

  it('marks what cannot be right, even to come back later', () => {
    expect(problems({ phone: '416555' }, false)).toEqual([{ field: 'phone' }]);
    expect(problems({ postalCode: '90210' }, false)).toEqual([{ field: 'postalCode' }]);
    expect(problems({ region: 'NY' })).toEqual([{ field: 'region' }]);
    for (const googleLink of ['my reviews', 'http://g.page/r/x', 'reviews', 'javascript:1']) {
      expect(problems({ googleLink }, false)).toEqual([{ field: 'googleLink' }]);
    }
  });

  it('names the day whose hours are missing, the same, or in each other', () => {
    const day = (...periods: [string, string][]) => ({
      week: weekOf([]).map((each) =>
        each.day === 5
          ? { day: 5, periods: periods.map(([open, close]) => ({ open, close })) }
          : each,
      ),
    });
    expect(problems(day(['11:00', '']))).toEqual([{ field: 'hoursTimes', day: 5 }]);
    expect(problems(day(['11:00', '11:00']))).toEqual([{ field: 'hoursTimes', day: 5 }]);
    const overlap = [{ field: 'hoursOverlap', day: 5 }];
    expect(problems(day(['17:00', '22:00'], ['11:00', '17:30']))).toEqual(overlap);
    expect(problems(day(['11:00', '01:00'], ['17:00', '22:00']))).toEqual(overlap);
    expect(problems(day(['11:00', '14:00'], ['17:00', '01:00']))).toEqual([]);
    expect(problems(day(['11:00', '17:00'], ['17:00', '22:00']))).toEqual([]);
  });

  it('writes a postal code the one way, and leaves anything else alone', () => {
    expect(tidyPostalCode(' m5v-0a1 ')).toBe('M5V 0A1');
    expect(tidyPostalCode(' 90210 ')).toBe('90210');
  });
});

describe('the colors to choose from', () => {
  const keys = (logo: string | null, own: string | null) =>
    swatchesFor(logo, own).map(({ key }) => key);

  it("starts from the logo's color, with the owner's own at the end", () => {
    expect(keys(RED, null)).toEqual(['logo', 'deeper', 'warmer', 'classic']);
    expect(keys(RED, '#0B5FA5')).toEqual(['logo', 'deeper', 'warmer', 'classic', 'own']);
    expect(swatchesFor(RED, '#0B5FA5').at(-1)?.base).toBe('#0B5FA5');
  });

  it('asks for a color when the logo has none, and starts from that one', () => {
    expect(keys(null, null)).toEqual([]);
    expect(keys(null, RED)).toEqual(['own', 'deeper', 'warmer', 'classic']);
  });

  it('keeps every one of them readable', () => {
    for (const color of [RED, '#FDFDFC', '#000000', '#FFE600', '#B8F2E6']) {
      for (const { key, proposal } of swatchesFor(color, null)) {
        for (const ratio of Object.values(proposal.contrast)) {
          expect(ratio, `${color} ${key}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('knows a saved theme again', () => {
    const [logo, deeper] = swatchesFor(RED, null).map(({ proposal }) => proposal.colors);
    if (logo === undefined || deeper === undefined) throw new Error('No swatches');
    expect(sameTheme(logo, { ...logo })).toBe(true);
    expect(sameTheme(logo, deeper)).toBe(false);
  });

  it('reads a color code with or without its #, short or long', () => {
    expect(colorCode(' 8c1c2b ')).toBe(RED);
    expect(colorCode('#8C1C2B')).toBe(RED);
    expect(colorCode('#abc')).toBe('#AABBCC');
    expect(colorCode('red')).toBeNull();
    expect(colorCode('#8C1C2')).toBeNull();
  });

  it('never rounds a contrast up', () => {
    expect(ratioText(4.49)).toBe('4.4');
    expect(ratioText(9)).toBe('9.0');
  });
});
