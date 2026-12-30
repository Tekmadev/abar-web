/**
 * The dashboard's settings in the Supabase stand-in (supabase-mock.ts): how guests order, the
 * Orders screens signed in, closing for a while and deleting, with the database's rules
 * (docs/DATA_MODEL.md, "A restaurant's settings"). Only a restaurant a test made can be changed:
 * the seed's are everyone's.
 */
import type { SettingsPage } from '@tekmadev/abar-shared/schemas';

import { type MockRestaurant, takesOrdersThere } from './setup-mock.ts';

/** An Orders screen: a tablet's session, and the restaurant it shows. */
export interface MockScreen {
  id: string;
  label: string;
  slug: string;
  active: boolean;
  pairedAt: string;
  /** The last time it asked for its orders. */
  seenAt: string | null;
}

type Answer = readonly [number, unknown];
type Args = Record<string, unknown>;

export const SETTINGS_ROUTES =
  'rpc/(?:get_restaurant_settings|save_ordering|save_halal|set_order_any_time|set_restaurant_paused|sign_out_screen|delete_restaurant)';

const notMine: Answer = [403, { code: '42501', message: 'permission denied' }];
const invalid: Answer = [400, { code: '22023', message: 'invalid' }];
const no = (error: string): Answer => [200, { ok: false, error }];
const plain = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().toLowerCase() : '';

const shown = (
  slug: string,
  columns: Record<string, unknown>,
  screens: readonly MockScreen[],
  /** Nobody signs up at a restaurant a test made. */
  guests = 0,
): SettingsPage => ({
  status: columns.status as SettingsPage['status'],
  timezone: String(columns.timezone),
  server_time: new Date().toISOString(),
  can_take_orders: takesOrdersThere(columns.region),
  takes_orders: columns.ordering_mode !== 'loyalty_only',
  order_url: typeof columns.external_order_url === 'string' ? columns.external_order_url : null,
  // Only a test restaurant has the column here ("test" of `POST /mock/menus`).
  order_any_time: typeof columns.order_any_time === 'boolean' ? columns.order_any_time : null,
  halal: {
    whole_menu: columns.whole_menu_halal === true,
    certified_by:
      typeof columns.halal_certified_by === 'string' ? columns.halal_certified_by : null,
    // "check" of `POST /mock/menus`: the dishes on its menu that name pork or alcohol.
    dishes_to_check: Array.isArray(columns.dishes_to_check)
      ? (columns.dishes_to_check as string[])
      : [],
  },
  screens: screens
    .filter((screen) => screen.active && screen.slug === slug)
    .map(({ id, label, pairedAt, seenAt }) => ({
      id,
      label,
      paired_at: pairedAt,
      last_seen_at: seenAt,
    })),
  guests,
  waiting_rewards: Math.ceil(guests / 10),
});

export function answerSettings(
  /** The restaurants the caller made, and so owns. */
  restaurants: readonly MockRestaurant[],
  /** The seed's that the caller runs. */
  seeded: readonly Record<string, unknown>[],
  screens: readonly MockScreen[],
  name: string,
  args: Args,
): Answer {
  const screen = screens.find(({ id, active }) => active && id === args.p_device_id);
  const restaurant = restaurants.find(({ id, slug }) =>
    name === 'rpc/sign_out_screen' ? slug === screen?.slug : id === args.p_restaurant_id,
  );
  if (restaurant === undefined) {
    const seed = seeded.find(({ id }) => id === args.p_restaurant_id);
    if (name === 'rpc/get_restaurant_settings' && seed !== undefined) {
      // Not the tablets other tests signed in.
      return [200, shown(String(seed.slug), seed, [], 48)];
    }
    return name === 'rpc/sign_out_screen' ? no('not_found') : notMine;
  }
  const { columns, slug } = restaurant;
  const saved = (): Answer => [200, { ok: true, settings: shown(slug, columns, screens) }];

  switch (name) {
    case 'rpc/get_restaurant_settings':
      return [200, shown(slug, columns, screens)];
    case 'rpc/save_ordering': {
      const url = args.p_order_url;
      if (typeof args.p_takes_orders !== 'boolean') return invalid;
      if (url !== null && !(typeof url === 'string' && url.startsWith('https://'))) return invalid;
      const there = takesOrdersThere(columns.region);
      if (args.p_takes_orders && !there) return no('not_in_region');
      if (!args.p_takes_orders && url === null && there) return no('needs_link');
      columns.ordering_mode = args.p_takes_orders ? 'abar_screen' : 'loyalty_only';
      columns.external_order_url = args.p_takes_orders ? null : url;
      return saved();
    }
    case 'rpc/save_halal': {
      const { p_on: on, p_certified_by: name } = args;
      if (typeof on !== 'boolean' || (name !== null && typeof name !== 'string')) return invalid;
      const oneLine = (name ?? '').replace(/\s+/g, ' ').trim();
      if (oneLine.length > 80) return invalid;
      columns.whole_menu_halal = on;
      columns.halal_certified_by = on && oneLine !== '' ? oneLine : null;
      return saved();
    }
    case 'rpc/set_order_any_time': {
      if (typeof args.p_on !== 'boolean') return invalid;
      if (typeof columns.order_any_time !== 'boolean') return no('not_found');
      columns.order_any_time = args.p_on;
      return saved();
    }
    case 'rpc/set_restaurant_paused': {
      if (columns.status === 'draft') return no('not_open');
      columns.status = args.p_paused === true ? 'paused' : 'live';
      return saved();
    }
    case 'rpc/sign_out_screen': {
      if (screen !== undefined) screen.active = false;
      return saved();
    }
    case 'rpc/delete_restaurant': {
      if (plain(args.p_name) !== plain(columns.name)) return no('wrong_name');
      for (const each of screens) if (each.slug === slug) each.active = false;
      columns.status = 'draft';
      // Nobody's any more.
      restaurant.ownerId = '';
      return [200, { ok: true }];
    }
    default:
      return [404, { message: `No function ${name}` }];
  }
}
