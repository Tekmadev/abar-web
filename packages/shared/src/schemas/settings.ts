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
  /** Guests order through Abar. Without, `order_url` leads to where they do. */
  takes_orders: z.boolean(),
  order_url: z.string().nullable(),
  screens: z.array(PairedScreen),
  /** What deleting the restaurant would take from its guests. */
  guests: z.int().min(0),
  waiting_rewards: z.int().min(0),
});
export type SettingsPage = z.infer<typeof SettingsPage>;

/** How guests order, as its owner sets it (`save_ordering()`). */
export const OrderingInput = z
  .strictObject({ takes_orders: z.boolean(), order_url: HttpsUrl.nullable() })
  .refine((input) => input.takes_orders || input.order_url !== null);
export type OrderingInput = z.infer<typeof OrderingInput>;

/** Why a setting was not changed, or the restaurant not deleted. */
export const SETTINGS_ERRORS = [
  'not_found',
  'needs_link',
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
