import { z } from 'zod';

import { HttpsUrl, Timestamp, TimeZoneName, Uuid } from './common';

/** The dashboard's settings (docs/DATA_MODEL.md, "A restaurant's settings"). */

/** An Orders screen that is signed in. */
export const PairedScreen = z.object({
  id: Uuid,
  label: z.string(),
  paired_at: Timestamp,
  last_seen_at: Timestamp.nullable(),
});
export type PairedScreen = z.infer<typeof PairedScreen>;

/** `get_restaurant_settings()`'s answer. */
export const SettingsPage = z.object({
  status: z.enum(['draft', 'live', 'paused']),
  timezone: TimeZoneName,
  server_time: Timestamp,
  /** Abar takes orders where the restaurant is. A database from before 20270109090000 has no such key. */
  can_take_orders: z.boolean().default(true),
  /**
   * Guests order through Abar. Without, `order_url` leads to where they do; where Abar takes no
   * orders at all it may be null.
   */
  takes_orders: z.boolean(),
  order_url: z.string().nullable(),
  /**
   * Whether a test restaurant takes orders outside its hours too; null for every other restaurant,
   * which has no such switch. A database from before 20270111090000 has no such key.
   */
  order_any_time: z.boolean().nullable().default(null),
  /**
   * "Our whole menu is halal": who certified it, null while the restaurant does not say so, and the
   * dishes on the live menus to look at first, because they name pork or alcohol. A database from
   * before 20270114090000 has no such key.
   */
  halal: z
    .object({ certified_by: z.string().nullable(), dishes_to_check: z.array(z.string()) })
    .nullable()
    .default(null),
  screens: z.array(PairedScreen),
  /** What deleting the restaurant would take from its guests. */
  guests: z.int().min(0),
  waiting_rewards: z.int().min(0),
});
export type SettingsPage = z.infer<typeof SettingsPage>;

/**
 * How guests order, as its owner sets it (`save_ordering()`). Whether a restaurant without orders
 * needs a link depends on where it is, so the database says that (`needs_link`).
 */
export const OrderingInput = z.strictObject({
  takes_orders: z.boolean(),
  order_url: HttpsUrl.nullable(),
});
export type OrderingInput = z.infer<typeof OrderingInput>;

/** Why a setting was not changed, or the restaurant not deleted. */
export const SETTINGS_ERRORS = [
  'not_found',
  'needs_link',
  /** Nothing says "halal" without the name of who certified it. */
  'needs_certifier',
  /** Abar takes no orders where the restaurant is. */
  'not_in_region',
  'not_open',
  'owner_only',
  'wrong_name',
  'orders_open',
] as const;
export type SettingsError = (typeof SETTINGS_ERRORS)[number];

const refused = z.object({ ok: z.literal(false), error: z.enum(SETTINGS_ERRORS) });

/** The answer of every function that changes a setting. */
export const SettingsResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), settings: SettingsPage }),
  refused,
]);
export type SettingsResult = z.infer<typeof SettingsResult>;

/** `delete_restaurant()`'s answer: there is nothing left to show. */
export const DeleteRestaurantResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  refused,
]);
export type DeleteRestaurantResult = z.infer<typeof DeleteRestaurantResult>;
