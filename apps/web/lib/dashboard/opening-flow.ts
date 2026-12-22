import { MAX_REWARD_EXPIRY_DAYS, MAX_TABLE_LABEL_LENGTH } from '@tekmadev/abar-shared/constants';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import {
  DEFAULT_GIFT_EXPIRY_DAYS,
  MAX_GIFT_LENGTH,
  MAX_GIFT_MIN_SPEND_CENTS,
  MAX_TABLES,
} from '@tekmadev/abar-shared/opening';
import { qrCodeLink, restaurantLink } from '@tekmadev/abar-shared/rules';
import type {
  OpeningError,
  OpeningResult,
  RestaurantOpening,
  RestaurantSetup,
  WelcomeGift,
  WelcomeGiftInput,
} from '@tekmadev/abar-shared/schemas';
import { defaultTheme, type ThemeColors } from '@tekmadev/abar-shared/theme';

import { moneyCents } from '@/lib/money';
import type { CardContent } from '@/lib/print/table-card';
import { formatMoney } from '@/lib/restaurants/labels';

/**
 * The QR codes page (C4) and setup's last steps apart from the screen: the tables an owner types,
 * the welcome gift, and what goes on a printed card. The server and the database check again.
 */

/** The answer to every change. The page reads itself again with it. */
export type OpeningActionResult =
  | Extract<OpeningResult, { ok: true }>
  | { ok: false; error: OpeningError | 'invalid' | 'signed_out' | 'unavailable' };
export type OpeningProblem = Extract<OpeningActionResult, { ok: false }>['error'];

/** The network failing is an answer like any other. */
export async function openingAnswer(
  action: Promise<OpeningActionResult>,
): Promise<OpeningActionResult> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

/** What went wrong with the tables, in words. */
export function tablesProblem(problem: OpeningProblem): string {
  switch (problem) {
    case 'not_found':
    case 'name_taken':
      return tStaff(`codesPage.errors.${problem}`);
    case 'too_many':
      return tStaff('codesPage.errors.too_many', { max: MAX_TABLES });
    default:
      return tStaff('codesPage.errors.failed');
  }
}

/** What went wrong with the gift or with opening, in words. */
export function openingProblem(problem: OpeningProblem): string {
  switch (problem) {
    case 'owner_only':
      return tStaff('setup.errors.ownerOnly');
    case 'not_ready':
      return tStaff('setup.errors.notReady');
    case 'not_found':
      return tStaff('setup.errors.notFound');
    case 'signed_out':
      return tStaff('setup.errors.signedOut');
    default:
      return tStaff('setup.errors.failed');
  }
}

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------

/** "Table 12" for a number; a name that says what it is stays as it is ("Patio 3"). */
export const tableName = (label: string) =>
  /^\d/.test(label) ? tStaff('codesPage.list.numbered', { label }) : label;

/** The names of a restaurant's first tables: "1" to "12". */
export const firstTables = (count: number) =>
  Array.from({ length: count }, (_, at) => String(at + 1));

/** A whole number from 1 to `max`, or null. */
export function countOf(typed: string, max: number): number | null {
  const count = /^\d{1,6}$/.test(typed.trim()) ? Number(typed) : 0;
  return count >= 1 && count <= max ? count : null;
}

/** "13-20", "Patio 1 - 4" or "Patio 1 to Patio 4": a name with a first and a last number. */
const RANGE = /^(.*?)(\d{1,4})\s*(?:-|–|—|\bto\b)\s*(.*?)(\d{1,4})$/i;

function rangeOf(name: string): string[] | null {
  const [, start = '', first, again = '', last] = RANGE.exec(name) ?? [];
  const from = Number(first);
  const to = Number(last);
  if (first === undefined || !(from < to)) return null;
  if (again !== '' && again.trim().toLowerCase() !== start.trim().toLowerCase()) return null;
  // One more than fits is enough to say that they do not.
  const count = Math.min(to - from, MAX_TABLES) + 1;
  return Array.from({ length: count }, (_, at) => `${start}${String(from + at)}`);
}

export type TypedTables =
  { ok: true; labels: string[] } | { ok: false; error: 'names' | 'nameLong' | 'too_many' };

/** The tables an owner typed: names between commas or on lines of their own, and ranges. */
export function typedTables(typed: string): TypedTables {
  const names = typed
    .split(/[,;\n]/)
    .map((name) => name.replace(/\s+/g, ' ').trim())
    .filter((name) => name !== '')
    .flatMap((name) => rangeOf(name) ?? [name]);
  const labels = names.filter(
    (name, at) => names.findIndex((each) => each.toLowerCase() === name.toLowerCase()) === at,
  );
  if (labels.length === 0) return { ok: false, error: 'names' };
  if (labels.some((label) => label.length > MAX_TABLE_LABEL_LENGTH)) {
    return { ok: false, error: 'nameLong' };
  }
  if (labels.length > MAX_TABLES) return { ok: false, error: 'too_many' };
  return { ok: true, labels };
}

// ---------------------------------------------------------------------------------------------
// The welcome gift
// ---------------------------------------------------------------------------------------------

/** The gift's form as it is typed. */
export interface TypedGift {
  readonly what: string;
  readonly minSpend: string;
  readonly expiry: string;
  readonly dineIn: boolean;
}

export function typedGift(gift: WelcomeGift | null): TypedGift {
  const cents = gift?.min_spend_cents ?? null;
  return {
    what: gift?.description ?? '',
    minSpend: cents === null ? '' : (cents / 100).toFixed(2).replace(/\.00$/, ''),
    expiry: String(gift?.expiry_days ?? DEFAULT_GIFT_EXPIRY_DAYS),
    dineIn: gift?.dine_in_only ?? true,
  };
}

export const GIFT_FIELDS = ['what', 'minSpend', 'expiry'] as const;
export type GiftField = (typeof GIFT_FIELDS)[number];

/** The form as what is saved, with every field that needs another look, in the form's order. */
export function checkGift(typed: TypedGift): { gift: WelcomeGiftInput; problems: GiftField[] } {
  const description = typed.what.replace(/\s+/g, ' ').trim();
  const cents = moneyCents(typed.minSpend);
  const days = countOf(typed.expiry, MAX_REWARD_EXPIRY_DAYS);
  const problems: GiftField[] = [];
  if (description === '' || description.length > MAX_GIFT_LENGTH) problems.push('what');
  if (cents !== null && cents > MAX_GIFT_MIN_SPEND_CENTS) problems.push('minSpend');
  if (days === null) problems.push('expiry');
  return {
    gift: {
      description,
      // "0" is as good as empty: any bill will do.
      min_spend_cents: cents === 0 ? null : cents,
      dine_in_only: typed.dineIn,
      expiry_days: days ?? DEFAULT_GIFT_EXPIRY_DAYS,
    },
    problems,
  };
}

// ---------------------------------------------------------------------------------------------
// The last look
// ---------------------------------------------------------------------------------------------

/** One thing guests need, or are better off with, before a restaurant opens. */
export interface OpeningPart {
  readonly key: 'details' | 'menu' | 'gift' | 'codes';
  readonly state: 'done' | 'missing' | 'optional';
  /** What there is, or why it is worth adding. */
  readonly detail: string;
  readonly action: 'change' | 'add' | 'publish';
}

export function openingParts(
  { needs, has_draft_menu: hasDraft, gift, tables, counter }: RestaurantOpening,
  { city, region }: Pick<RestaurantSetup, 'city' | 'region'>,
): OpeningPart[] {
  const done = (key: OpeningPart['key'], detail: string): OpeningPart => ({
    key,
    state: 'done',
    detail,
    action: 'change',
  });
  return [
    needs.includes('details')
      ? {
          key: 'details',
          state: 'missing',
          detail: tStaff('setup.open.noDetails'),
          action: 'add',
        }
      : done('details', [city, region].filter(Boolean).join(', ')),
    needs.includes('menu')
      ? {
          key: 'menu',
          state: 'missing',
          detail: tStaff(hasDraft ? 'setup.open.draftMenu' : 'setup.open.noMenu'),
          action: hasDraft ? 'publish' : 'add',
        }
      : done('menu', tStaff('setup.open.menuReady')),
    gift === null
      ? { key: 'gift', state: 'optional', detail: tStaff('setup.open.noGift'), action: 'add' }
      : done('gift', gift.description),
    tables.length > 0
      ? done('codes', tStaffPlural('setup.open.tables', tables.length))
      : counter === null
        ? { key: 'codes', state: 'optional', detail: tStaff('setup.open.noCodes'), action: 'add' }
        : done('codes', tStaff('setup.open.wholeRestaurant')),
  ];
}

// ---------------------------------------------------------------------------------------------
// The printed cards
// ---------------------------------------------------------------------------------------------

/** What every card of a restaurant has on it. */
export interface CardRestaurant {
  name: string;
  slug: string;
  hasLogo: boolean;
  theme: ThemeColors | null;
  currency: string;
  /** Guests order through Abar after scanning. */
  takesOrders: boolean;
  gift: { what: string; minSpendCents: number | null } | null;
}

/** A table's code, or the one for the whole restaurant (`label` null). */
export interface PrintedCode {
  label: string | null;
  code: string;
}

/**
 * What goes on a card. Without a code (there is none yet) it leads to the restaurant's page, so a
 * picture of one is never a code that does not work.
 */
export function cardContent(restaurant: CardRestaurant, printed: PrintedCode | null): CardContent {
  const { name, slug, hasLogo, currency, takesOrders, gift } = restaurant;
  const theme = restaurant.theme ?? defaultTheme;
  const url = printed === null ? restaurantLink(slug) : qrCodeLink(printed.code);
  const what = gift?.what.trim() ?? '';
  const label = printed?.label ?? null;
  const cents = gift?.minSpendCents ?? null;
  const minSpend = cents === null ? null : formatMoney(cents, currency, true);
  return {
    restaurant: name,
    hasLogo,
    colors: { background: theme.headerBg, text: theme.onHeader },
    url,
    headline:
      what === ''
        ? tStaff(takesOrders ? 'codesPage.card.scan' : 'codesPage.card.scanNoOrders')
        : tStaff(takesOrders ? 'codesPage.card.scanGift' : 'codesPage.card.scanGiftNoOrders'),
    gift: what === '' ? null : what,
    note:
      what === ''
        ? null
        : minSpend === null
          ? tStaff('codesPage.card.nextVisit')
          : tStaff('codesPage.card.nextVisitOnBills', { amount: minSpend }),
    table: label === null ? null : tableName(label),
    link: tStaff('codesPage.card.link', { link: url.replace(/^https:\/\//, '') }),
  };
}

/** Every code there is to print: the tables in their order, then the whole restaurant. */
export function printedCodes(opening: RestaurantOpening): PrintedCode[] {
  const tables = opening.tables.flatMap(({ label, code }) =>
    code === null ? [] : [{ label, code }],
  );
  return opening.counter === null
    ? tables
    : [...tables, { label: null, code: opening.counter.code }];
}

export const giftOnCard = (gift: WelcomeGift | null): CardRestaurant['gift'] =>
  gift === null ? null : { what: gift.description, minSpendCents: gift.min_spend_cents };
