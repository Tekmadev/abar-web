import {
  CANADIAN_REGIONS,
  MAX_PERIODS_A_DAY,
  MAX_RESTAURANT_NAME_LENGTH,
} from '@tekmadev/abar-shared/constants';
import { nanpDigits, toE164 } from '@tekmadev/abar-shared/phone';
import type {
  CreateRestaurantError,
  OpeningHours,
  RestaurantBasics,
  RestaurantOpening,
  RestaurantSetup,
} from '@tekmadev/abar-shared/schemas';
import {
  THEME_ALTERNATES,
  type ThemeAlternate,
  themeAlternates,
  type ThemeColors,
  themeFromColor,
  type ThemeProposal,
} from '@tekmadev/abar-shared/theme';

/**
 * The setup pages (C1) apart from the screen: what an owner types as what is saved, what is
 * missing or wrong, and the colors to choose from. The server checks everything again.
 */

/** The steps there are, in order. */
export const SETUP_STEPS = ['basics', 'brand', 'menu', 'offer', 'open'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/**
 * Which step `?step=` asks for. Without one, the first that is not done; a restaurant that is open
 * has none left (`live`). Without `opening` (it could not be read) the steps end at the menu.
 */
export function setupStep(
  wanted: string | undefined,
  setup: RestaurantSetup | null,
  opening: RestaurantOpening | null,
): SetupStep | 'live' {
  // Nothing comes before the restaurant itself.
  if (setup === null) return 'basics';
  // Closed for a while counts too: nothing is left to set up.
  const isOpen = opening !== null && opening.status !== 'draft';
  const step = SETUP_STEPS.slice(0, opening === null ? 3 : undefined).find(
    (each) => each === wanted,
  );
  if (step !== undefined) return step === 'open' && isOpen ? 'live' : step;
  if (isOpen) return 'live';
  if (!basicsDone(setup)) return 'basics';
  if (setup.theme === null) return 'brand';
  if (opening === null || opening.needs.includes('menu')) return 'menu';
  return opening.gift === null ? 'offer' : 'open';
}

/** The steps that still wait for something: one can be left for later. */
export const stepsLeft = (setup: RestaurantSetup, opening: RestaurantOpening): SetupStep[] => [
  ...(opening.needs.includes('details') ? ['basics' as const] : []),
  ...(setup.theme === null ? ['brand' as const] : []),
  ...(opening.needs.includes('menu') ? ['menu' as const] : []),
  ...(opening.gift === null ? ['offer' as const] : []),
];

/** Enough to open: where it is and when. */
const basicsDone = ({ city, region, hours }: RestaurantSetup) =>
  city !== null && region !== null && hours.length > 0;

// ---------------------------------------------------------------------------------------------
// Opening hours
// ---------------------------------------------------------------------------------------------

/** `HH:MM`, or empty while a time is being typed. */
export interface Period {
  readonly open: string;
  readonly close: string;
}
/** A day with no periods is closed. */
export interface DayHours {
  readonly day: number;
  readonly periods: readonly Period[];
}

/** Monday first, as restaurants write their hours. 0 is Sunday. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** What the first day switched on starts with; the next ones copy the day before them. */
const FIRST_PERIOD: Period = { open: '11:00', close: '22:00' };

export function weekOf(hours: OpeningHours): DayHours[] {
  return WEEK.map((day) => ({
    day,
    periods: hours
      .filter((period) => period.day === day)
      .map(({ open, close }) => ({ open: open.slice(0, 5), close: close.slice(0, 5) }))
      .sort((a, b) => a.open.localeCompare(b.open)),
  }));
}

const hoursOf = (week: readonly DayHours[]): OpeningHours =>
  week.flatMap(({ day, periods }) =>
    [...periods]
      .sort((a, b) => a.open.localeCompare(b.open))
      .map(({ open, close }) => ({ day, open, close })),
  );

const changeDay = (
  week: readonly DayHours[],
  day: number,
  periods: readonly Period[],
): DayHours[] => week.map((each) => (each.day === day ? { day, periods } : each));

/** Switches a day on, with the hours of the last open day before it, or off. */
export function setDayOpen(week: readonly DayHours[], day: number, open: boolean): DayHours[] {
  if (!open) return changeDay(week, day, []);
  const at = week.findIndex((each) => each.day === day);
  const before = week.slice(0, at).findLast(({ periods }) => periods.length > 0);
  const any = before ?? week.find(({ periods }) => periods.length > 0);
  return changeDay(week, day, any?.periods ?? [FIRST_PERIOD]);
}

export function setPeriod(
  week: readonly DayHours[],
  day: number,
  index: number,
  period: Period,
): DayHours[] {
  const periods = week.find((each) => each.day === day)?.periods ?? [];
  return changeDay(
    week,
    day,
    periods.map((each, at) => (at === index ? period : each)),
  );
}

/** Another period for a day that closes in between, left empty: only the owner knows it. */
export function addPeriod(week: readonly DayHours[], day: number): DayHours[] {
  const periods = week.find((each) => each.day === day)?.periods ?? [];
  return changeDay(week, day, [...periods, { open: '', close: '' }]);
}

export function removePeriod(week: readonly DayHours[], day: number, index: number): DayHours[] {
  const periods = week.find((each) => each.day === day)?.periods ?? [];
  return changeDay(
    week,
    day,
    periods.filter((_, at) => at !== index),
  );
}

/** One day's hours on all seven. */
export function copyToAll(week: readonly DayHours[], day: number): DayHours[] {
  const periods = week.find((each) => each.day === day)?.periods ?? [];
  return week.map((each) => ({ ...each, periods }));
}

export const canAddPeriod = ({ periods }: DayHours) =>
  periods.length > 0 && periods.length < MAX_PERIODS_A_DAY;

/** It closes after midnight: "22:00 to 02:00". */
export const closesNextDay = ({ open, close }: Period) =>
  open !== '' && close !== '' && close < open;

/** What is wrong with a day's hours, if anything. */
function dayProblem({ periods }: DayHours): 'times' | 'overlap' | null {
  if (periods.some(({ open, close }) => open === '' || close === '' || open === close)) {
    return 'times';
  }
  const sorted = [...periods].sort((a, b) => a.open.localeCompare(b.open));
  const overlap = sorted.some((period, at) => {
    const next = sorted[at + 1];
    return next !== undefined && (closesNextDay(period) || period.close > next.open);
  });
  return overlap ? 'overlap' : null;
}

// ---------------------------------------------------------------------------------------------
// Step 1
// ---------------------------------------------------------------------------------------------

/** The form as it is typed. */
export interface TypedBasics {
  readonly name: string;
  readonly cuisine: string;
  /** Ten digits, without the +1. */
  readonly phone: string;
  readonly address: string;
  readonly city: string;
  /** A code of `CANADIAN_REGIONS`, or empty. */
  readonly region: string;
  readonly postalCode: string;
  readonly timezone: string;
  readonly week: readonly DayHours[];
  readonly googleLink: string;
}

export function typedBasics(setup: RestaurantSetup | null): TypedBasics {
  return {
    name: setup?.name ?? '',
    cuisine: setup?.cuisine ?? '',
    phone: nanpDigits(setup?.phone ?? ''),
    address: setup?.address_line1 ?? '',
    city: setup?.city ?? '',
    region: CANADIAN_REGIONS.find((region) => region === setup?.region) ?? '',
    postalCode: setup?.postal_code ?? '',
    timezone: setup?.timezone ?? 'America/Toronto',
    week: weekOf(setup?.hours ?? []),
    googleLink: setup?.google_review_url ?? '',
  };
}

/** "M5V 0A1" from however it was typed, or as it is when it is no postal code. */
export function tidyPostalCode(typed: string): string {
  const plain = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return plain.length === 6 ? `${plain.slice(0, 3)} ${plain.slice(3)}` : typed.trim();
}
const POSTAL_CODE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] \d[ABCEGHJ-NPRSTV-Z]\d$/;

/** A pasted link, with the https:// people leave out. Null when it is no link. */
export function httpsLink(typed: string): string | null {
  const link = /^[a-z]+:/i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(link) || /\s/.test(link) || link.length > 500) return null;
  const url = new URL(link);
  return url.protocol === 'https:' && url.hostname.includes('.') ? url.toString() : null;
}

/** A field of step 1 that needs another look, and for the hours the day. */
export type BasicsProblem =
  | {
      field: 'name' | 'city' | 'region' | 'postalCode' | 'phone' | 'googleLink' | 'hoursNone';
    }
  | { field: 'hoursTimes' | 'hoursOverlap'; day: number };

const orNull = (typed: string) => (typed.trim() === '' ? null : typed.trim());

/**
 * The form as what is saved, with everything wrong in it, in the form's order. To go on
 * (`whole`), the city, province and opening hours are needed too; to save and come back, only
 * what is there has to be right.
 */
export function checkBasics(
  typed: TypedBasics,
  { whole }: { whole: boolean },
): { basics: RestaurantBasics; problems: BasicsProblem[] } {
  const name = typed.name.replace(/\s+/g, ' ').trim();
  const phone = typed.phone === '' ? null : (toE164(typed.phone) ?? null);
  const postalCode = orNull(tidyPostalCode(typed.postalCode));
  const region = CANADIAN_REGIONS.find((each) => each === typed.region) ?? null;
  const typedLink = typed.googleLink.trim();
  const googleLink = typedLink === '' ? null : httpsLink(typedLink);

  const problems: BasicsProblem[] = [];
  if (name === '' || name.length > MAX_RESTAURANT_NAME_LENGTH) problems.push({ field: 'name' });
  if (typed.phone !== '' && phone === null) problems.push({ field: 'phone' });
  if (whole && orNull(typed.city) === null) problems.push({ field: 'city' });
  if (whole && region === null) problems.push({ field: 'region' });
  if (postalCode !== null && !POSTAL_CODE.test(postalCode)) problems.push({ field: 'postalCode' });
  if (whole && typed.week.every(({ periods }) => periods.length === 0)) {
    problems.push({ field: 'hoursNone' });
  }
  for (const day of typed.week) {
    const problem = dayProblem(day);
    if (problem !== null) {
      problems.push({ field: problem === 'times' ? 'hoursTimes' : 'hoursOverlap', day: day.day });
    }
  }
  if (typedLink !== '' && googleLink === null) problems.push({ field: 'googleLink' });

  return {
    basics: {
      name,
      cuisine: orNull(typed.cuisine),
      phone,
      address_line1: orNull(typed.address),
      city: orNull(typed.city),
      region,
      postal_code: postalCode,
      timezone: typed.timezone,
      hours: hoursOf(typed.week),
      google_review_url: googleLink,
    },
    problems,
  };
}

// ---------------------------------------------------------------------------------------------
// Step 2
// ---------------------------------------------------------------------------------------------

/** `logo` is the logo's color, `own` the one picked by hand or saved before. */
export const SWATCH_KEYS = ['logo', 'own', ...THEME_ALTERNATES] as const;
export type SwatchKey = 'logo' | 'own' | ThemeAlternate;

/** A color to choose. The server works the same theme out from `base` and `key`. */
export interface Swatch {
  readonly key: SwatchKey;
  readonly base: string;
  readonly proposal: ThemeProposal;
}

/** The theme a swatch stands for. The owner chose it, so black and white are fine too. */
export const swatchTheme = (base: string, key: SwatchKey): ThemeProposal =>
  key === 'logo' || key === 'own'
    ? themeFromColor(base, { chosen: true })
    : themeAlternates(base)[key];

/**
 * The colors to choose from: the logo's, then deeper, warmer and black, then the owner's own. A
 * logo without a color, or none at all, leaves the owner's own to start from.
 */
export function swatchesFor(logoColor: string | null, ownColor: string | null): Swatch[] {
  const base = logoColor ?? ownColor;
  if (base === null) return [];
  const keys: SwatchKey[] = [logoColor === null ? 'own' : 'logo', ...THEME_ALTERNATES];
  const swatches = keys.map((key) => ({ key, base, proposal: swatchTheme(base, key) }));
  return logoColor === null || ownColor === null
    ? swatches
    : [...swatches, { key: 'own', base: ownColor, proposal: swatchTheme(ownColor, 'own') }];
}

/** `#A3162B` from however a color code was typed, or null while it is none. */
export function colorCode(typed: string): string | null {
  const plain = typed.trim().replace(/^#/, '').toUpperCase();
  if (/^[0-9A-F]{6}$/.test(plain)) return `#${plain}`;
  if (/^[0-9A-F]{3}$/.test(plain)) return `#${plain.replace(/./g, '$&$&')}`;
  return null;
}

export const sameTheme = (a: ThemeColors, b: ThemeColors) =>
  a.primary === b.primary && a.headerBg === b.headerBg && a.primarySoft === b.primarySoft;

/** "7.4", cut and not rounded, so 4.49 never reads as passing. */
export const ratioText = (ratio: number) => (Math.floor(ratio * 10) / 10).toFixed(1);

// ---------------------------------------------------------------------------------------------
// What the server answers
// ---------------------------------------------------------------------------------------------

type NotSaved = 'not_found' | 'invalid' | 'signed_out' | 'unavailable';

export type SaveBasicsResult =
  { ok: true; slug: string } | { ok: false; error: CreateRestaurantError | NotSaved };
export type SaveColorResult = { ok: true } | { ok: false; error: NotSaved };
export type UploadLogoResult =
  { ok: true; logoPath: string } | { ok: false; error: NotSaved | 'not_an_image' | 'too_small' };
