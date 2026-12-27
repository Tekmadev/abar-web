/**
 * Opening a restaurant in the Supabase stand-in (supabase-mock.ts): its tables with their codes,
 * the welcome gift and the step that lets guests in, with the database's rules
 * (docs/DATA_MODEL.md, "Opening a restaurant"), for the restaurants a test made (setup-mock.ts).
 * Once one is open, guests find it, its menu and its codes here too.
 */
import { randomInt, randomUUID } from 'node:crypto';

import { MAX_TABLE_LABEL_LENGTH } from '@tekmadev/abar-shared/constants';
import { MAX_TABLES, type OpeningNeed } from '@tekmadev/abar-shared/opening';
import type { RestaurantOpening, WelcomeGift } from '@tekmadev/abar-shared/schemas';

import type { MadeFacts } from './numbers-mock.ts';
import type { MockRestaurant } from './setup-mock.ts';

interface MockTable {
  id: string;
  label: string;
  code: string;
  scans: number;
  active: boolean;
}

interface MockOpening {
  tables: MockTable[];
  counter: { code: string; scan_count: number } | null;
  gift: WelcomeGift | null;
  openedAt: string | null;
}

/** By the restaurant's id. */
export type OpeningState = Map<string, MockOpening>;
export const newOpeningState = (): OpeningState => new Map();

/** What the stand-in's menus say about a restaurant. */
export interface MockMenuFacts {
  /** A live menu with a dish on it. */
  published: boolean;
  draft: boolean;
}

type Answer = readonly [number, unknown];
type Args = Record<string, unknown>;

export const OPENING_ROUTES =
  'rpc/(?:get_opening|add_tables|rename_table|remove_table|add_counter_code|save_welcome_gift|open_restaurant)';

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const newCode = () =>
  Array.from({ length: 8 }, () => CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length))).join('');
const tidy = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const notMine: Answer = [403, { code: '42501', message: 'permission denied' }];
const invalid: Answer = [400, { code: '22023', message: 'invalid' }];
const no = (error: string, details: object = {}): Answer => [200, { ok: false, error, ...details }];

function openingOf(state: OpeningState, restaurantId: string): MockOpening {
  const found = state.get(restaurantId);
  if (found !== undefined) return found;
  const fresh: MockOpening = { tables: [], counter: null, gift: null, openedAt: null };
  state.set(restaurantId, fresh);
  return fresh;
}

function needsOf({ columns }: MockRestaurant, menu: MockMenuFacts): OpeningNeed[] {
  const details =
    columns.city !== null &&
    columns.region !== null &&
    Array.isArray(columns.hours) &&
    columns.hours.length > 0;
  return [...(details ? [] : ['details' as const]), ...(menu.published ? [] : ['menu' as const])];
}

const shown = (
  restaurant: MockRestaurant,
  opening: MockOpening,
  menu: MockMenuFacts,
): RestaurantOpening => ({
  status: restaurant.columns.status as RestaurantOpening['status'],
  opened_at: opening.openedAt,
  currency: String(restaurant.columns.currency),
  takes_orders: restaurant.columns.ordering_mode !== 'loyalty_only',
  needs: needsOf(restaurant, menu),
  has_draft_menu: menu.draft,
  gift: opening.gift,
  tables: opening.tables
    .filter(({ active }) => active)
    .map(({ id, label, code, scans }) => ({ id, label, code, scan_count: scans })),
  counter: opening.counter,
});

export function answerOpening(
  state: OpeningState,
  /** The restaurants the caller made, and so owns. */
  restaurants: readonly MockRestaurant[],
  menuOf: (restaurantId: string) => MockMenuFacts,
  name: string,
  args: Args,
): Answer {
  const restaurant =
    typeof args.p_table_id === 'string'
      ? restaurants.find(({ id }) =>
          openingOf(state, id).tables.some((table) => table.id === args.p_table_id),
        )
      : restaurants.find(({ id }) => id === args.p_restaurant_id);
  if (restaurant === undefined) {
    return typeof args.p_table_id === 'string' ? no('not_found') : notMine;
  }
  const opening = openingOf(state, restaurant.id);
  const menu = menuOf(restaurant.id);
  const saved = (): Answer => [200, { ok: true, opening: shown(restaurant, opening, menu) }];
  const here = opening.tables.filter(({ active }) => active);
  const table = here.find(({ id }) => id === args.p_table_id);

  switch (name) {
    case 'rpc/get_opening':
      return [200, shown(restaurant, opening, menu)];
    case 'rpc/add_tables': {
      const labels = (Array.isArray(args.p_labels) ? args.p_labels : [])
        .map(tidy)
        .filter((label, at, all) => all.findIndex((each) => same(each, label)) === at);
      if (
        labels.length === 0 ||
        labels.some((label) => label === '' || label.length > MAX_TABLE_LABEL_LENGTH)
      ) {
        return invalid;
      }
      const others = here.filter(({ label }) => !labels.some((each) => same(each, label)));
      if (others.length + labels.length > MAX_TABLES) return no('too_many');
      for (const label of labels) {
        if (here.some((each) => same(each.label, label))) continue;
        const gone = opening.tables.find((each) => !each.active && same(each.label, label));
        opening.tables = opening.tables.filter((each) => each !== gone);
        opening.tables.push(
          gone === undefined
            ? { id: randomUUID(), label, code: newCode(), scans: 0, active: true }
            : { ...gone, label, active: true },
        );
      }
      return saved();
    }
    case 'rpc/rename_table': {
      const label = tidy(args.p_label);
      if (table === undefined) return no('not_found');
      if (label === '' || label.length > MAX_TABLE_LABEL_LENGTH) return invalid;
      if (here.some((each) => each !== table && same(each.label, label))) return no('name_taken');
      table.label = label;
      return saved();
    }
    case 'rpc/remove_table': {
      if (table !== undefined) table.active = false;
      return saved();
    }
    case 'rpc/add_counter_code': {
      opening.counter ??= { code: newCode(), scan_count: 0 };
      return saved();
    }
    case 'rpc/save_welcome_gift': {
      const gift = args.p_gift as Record<string, unknown>;
      const description = tidy(gift.description);
      if (description === '' || typeof gift.expiry_days !== 'number') return invalid;
      opening.gift = {
        id: opening.gift?.id ?? randomUUID(),
        title: opening.gift?.title ?? tidy(gift.title),
        description,
        min_spend_cents: typeof gift.min_spend_cents === 'number' ? gift.min_spend_cents : null,
        dine_in_only: gift.dine_in_only === true,
        expiry_days: gift.expiry_days,
      };
      return saved();
    }
    case 'rpc/open_restaurant': {
      const needs = needsOf(restaurant, menu);
      if (restaurant.columns.status !== 'live') {
        if (needs.length > 0) return no('not_ready', { needs });
        restaurant.columns.status = 'live';
        opening.openedAt ??= new Date().toISOString();
      }
      return saved();
    }
    default:
      return [404, { message: `No function ${name}` }];
  }
}

/** `get_opening` for one of the seed's restaurants, which are all open: the gift guests see there. */
export function seedOpening(profile: Record<string, unknown>): RestaurantOpening {
  const offer = profile.welcome_offer as (WelcomeGift & { reward_description: string }) | null;
  return {
    status: profile.status as RestaurantOpening['status'],
    opened_at: '2026-01-05T15:00:00Z',
    currency: String(profile.currency),
    takes_orders: profile.ordering_mode !== 'loyalty_only',
    needs: [],
    has_draft_menu: false,
    gift:
      offer === null
        ? null
        : {
            id: offer.id,
            title: offer.title,
            description: offer.reward_description,
            min_spend_cents: offer.min_spend_cents,
            dine_in_only: offer.dine_in_only,
            expiry_days: offer.expiry_days,
          },
    tables: [],
    counter: null,
  };
}

/** What the dashboard's home page says about a restaurant a test made (numbers-mock.ts). */
export function openingFacts(state: OpeningState, { id, columns }: MockRestaurant): MadeFacts {
  const { tables, counter, gift, openedAt } = openingOf(state, id);
  const active = tables.filter((table) => table.active);
  return {
    currency: String(columns.currency),
    status: columns.status as MadeFacts['status'],
    openedAt,
    codes: active.length > 0 || counter !== null,
    gift: gift !== null,
    scans: tables.reduce((sum, { scans }) => sum + scans, counter?.scan_count ?? 0),
  };
}

/** A restaurant as guests get it once it has opened, closed for a while or not. */
const isFound = ({ columns }: MockRestaurant) => columns.status !== 'draft';

/** An open restaurant as guests get it, in the shape of another one's profile. */
export function guestProfile(
  state: OpeningState,
  restaurant: MockRestaurant,
  like: Record<string, unknown>,
): Record<string, unknown> | null {
  const { id, slug, columns } = restaurant;
  if (!isFound(restaurant)) return null;
  const { gift } = openingOf(state, id);
  const own = Object.keys(like).filter((key) => key in columns);
  return {
    ...Object.fromEntries(own.map((key) => [key, columns[key]])),
    // A test restaurant that takes orders at any time shows no hours.
    ...(columns.order_any_time === true ? { hours: [] } : {}),
    id,
    slug,
    welcome_offer:
      gift === null
        ? null
        : {
            id: gift.id,
            title: gift.title,
            reward_description: gift.description,
            min_spend_cents: gift.min_spend_cents,
            dine_in_only: gift.dine_in_only,
            expiry_days: gift.expiry_days,
            valid_days: null,
            valid_start_time: null,
            valid_end_time: null,
          },
  };
}

/** `resolve_qr_code` for a code made here: counted, and only once the restaurant is open. */
export function guestCode(
  state: OpeningState,
  restaurants: readonly MockRestaurant[],
  code: string,
): Record<string, unknown> | null {
  for (const { id, slug, columns } of restaurants.filter(isFound)) {
    const { tables, counter } = openingOf(state, id);
    const table = tables.find((each) => each.active && each.code === code);
    if (table === undefined && counter?.code !== code) continue;
    if (table !== undefined) table.scans += 1;
    else if (counter !== null) counter.scan_count += 1;
    return {
      restaurant_slug: slug,
      restaurant_name: columns.name,
      table_id: table?.id ?? null,
      table_label: table?.label ?? null,
      kind: table === undefined ? 'counter' : 'table',
    };
  }
  return null;
}
