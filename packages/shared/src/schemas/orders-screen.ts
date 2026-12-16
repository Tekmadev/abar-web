import { z } from 'zod';

import {
  MAX_CANCEL_REASON_LENGTH,
  MAX_DEVICE_LABEL_LENGTH,
  MAX_DONE_ORDERS_ON_BOARD,
} from '../constants';
import { Timestamp, Uuid } from './common';
import { ORDER_STATUSES, PlacedOrder } from './orders';
import { RESTAURANT_STATUSES, RestaurantTheme } from './restaurant';

/** `restaurant_members.role`. */
export const MEMBER_ROLES = ['owner', 'manager'] as const;

/** A restaurant the signed-in person runs: `get_managed_restaurants()`. */
export const ManagedRestaurant = z.object({
  id: Uuid,
  slug: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(RESTAURANT_STATUSES),
  logo_path: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
});
export type ManagedRestaurant = z.infer<typeof ManagedRestaurant>;

export const ManagedRestaurants = z.array(ManagedRestaurant);

/** A name for an Orders screen, as the owner types it. */
export const DeviceLabel = z.string().trim().min(1).max(MAX_DEVICE_LABEL_LENGTH);

/** Why `complete_device_pairing()` did not make the session an Orders screen. */
export const DEVICE_PAIRING_ERRORS = ['not_anonymous', 'already_paired', 'expired'] as const;
export type DevicePairingError = (typeof DEVICE_PAIRING_ERRORS)[number];

/** An Orders screen, as the board and the pairing name it. */
export const OrdersDevice = z.object({
  id: Uuid,
  label: z.string().min(1).max(MAX_DEVICE_LABEL_LENGTH),
});
export type OrdersDevice = z.infer<typeof OrdersDevice>;

/** `complete_device_pairing()`'s answer. */
export const DevicePairingResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), device: OrdersDevice.extend({ restaurant_id: Uuid }) }),
  z.object({ ok: z.literal(false), error: z.enum(DEVICE_PAIRING_ERRORS) }),
]);
export type DevicePairingResult = z.infer<typeof DevicePairingResult>;

/**
 * An Orders screen's board: `get_orders_board()`, or null when the caller is not an active
 * screen. `active` are the orders still to finish from the last day, newest first; `done` are
 * today's served and cancelled orders (the restaurant's local day), the latest first, with
 * `done_count` counting them all. `server_time` is the database's clock, for ages like "3 min".
 */
export const OrdersBoard = z.object({
  restaurant: z.object({
    id: Uuid,
    slug: z.string().min(1),
    name: z.string().min(1),
    logo_path: z.string().nullable(),
    /** A theme that no longer passes the checks falls back to Abar's, as on diner pages. */
    theme: RestaurantTheme.nullable().catch(null),
    timezone: z.string().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
  device: OrdersDevice,
  active: z.array(PlacedOrder),
  done: z.array(PlacedOrder).max(MAX_DONE_ORDERS_ON_BOARD),
  done_count: z.int().min(0),
  server_time: Timestamp,
});
export type OrdersBoard = z.infer<typeof OrdersBoard>;

/** Why `set_order_status()` did not move an order. */
export const SET_ORDER_STATUS_ERRORS = [
  /** No such order for the caller. */
  'not_found',
  /** Another screen moved it first; `order` is how it is now. */
  'changed',
  /** Not a step the order can take (`ORDER_TRANSITIONS`). */
  'not_allowed',
  /** Cancelling needs a reason the diner will see. */
  'reason_required',
] as const;
export type SetOrderStatusError = (typeof SET_ORDER_STATUS_ERRORS)[number];

/** What an Orders screen sends to move an order: the status it showed, and the next one. */
export const SetOrderStatusInput = z.object({
  orderId: Uuid,
  from: z.enum(ORDER_STATUSES),
  to: z.enum(ORDER_STATUSES),
  reason: z.string().trim().min(1).max(MAX_CANCEL_REASON_LENGTH).optional(),
});
export type SetOrderStatusInput = z.infer<typeof SetOrderStatusInput>;

/** `set_order_status()`'s answer. */
export const SetOrderStatusResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), order: PlacedOrder }),
  z.object({
    ok: z.literal(false),
    error: z.enum(SET_ORDER_STATUS_ERRORS),
    order: PlacedOrder.optional(),
  }),
]);
export type SetOrderStatusResult = z.infer<typeof SetOrderStatusResult>;
