import { z } from 'zod';

import {
  MAX_CANCEL_REASON_LENGTH,
  MAX_CART_LINES,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_QUANTITY,
  MAX_ORDER_NOTES_LENGTH,
  MAX_SUBTOTAL_CENTS,
  MAX_TABLE_LABEL_LENGTH,
} from '../constants';
import { Cents, CurrencyCode, PriceDeltaCents, Timestamp, Uuid } from './common';

export const ORDER_STATUSES = [
  'new',
  'accepted',
  'preparing',
  'ready',
  'served',
  'cancelled',
] as const;
export const ORDER_CHANNELS = ['web', 'app'] as const;

/**
 * `order_items.variant_snapshot`: the variant as it was when the order was placed, so old
 * orders stay readable after the menu changes. Snapshots mirror the columns, so snake_case.
 */
export const VariantSnapshot = z.strictObject({
  id: Uuid,
  name: z.string().min(1),
  price_cents: Cents,
});
export type VariantSnapshot = z.infer<typeof VariantSnapshot>;

/** One entry of `order_items.modifiers_snapshot`. `free` options were charged at 0. */
export const ModifierSnapshot = z.strictObject({
  group_id: Uuid,
  group: z.string().min(1),
  option_id: Uuid,
  name: z.string().min(1),
  price_delta_cents: PriceDeltaCents,
  free: z.boolean(),
});
export type ModifierSnapshot = z.infer<typeof ModifierSnapshot>;

export const ModifiersSnapshot = z.array(ModifierSnapshot);

/** A priced order line as the server writes it to `order_items`. */
export const OrderLineRecord = z.strictObject({
  item_id: Uuid,
  name_snapshot: z.string().min(1).max(120),
  variant_snapshot: VariantSnapshot.nullable(),
  modifiers_snapshot: ModifiersSnapshot,
  quantity: z.int().min(1).max(MAX_ITEM_QUANTITY),
  unit_price_cents: Cents,
  line_total_cents: z.int().min(0),
  notes: z.string().max(200).nullable(),
});
export type OrderLineRecord = z.infer<typeof OrderLineRecord>;

/**
 * What can stop an order, as `place_order()` reports it. The first group are the cart's own
 * problems, which `priceCart` finds too; the rest only the server can see. Each code has copy
 * under `cartIssue`.
 */
export const CART_ISSUE_CODES = [
  'item_not_found',
  'item_unavailable',
  'item_sold_out',
  'not_available_now',
  'variant_required',
  'variant_not_found',
  'variant_not_allowed',
  'price_missing',
  'negative_price',
  'option_not_found',
  'option_duplicate',
  'option_unavailable',
  'too_few_options',
  'too_many_options',
  'cart_empty',
  'subtotal_too_large',
] as const;
export const ORDER_ISSUE_CODES = [
  /** The restaurant is not live (a draft, paused or archived), or there is no such slug. */
  'restaurant_unavailable',
  /** The restaurant takes orders elsewhere (`ordering_mode` is `loyalty_only`). */
  'ordering_off',
  /** Outside the restaurant's opening hours. */
  'restaurant_closed',
  /** The table id or typed number is not one of the restaurant's active tables. */
  'table_not_found',
  /** No table, at a restaurant that has tables. */
  'table_required',
  /** More than `ORDER_RATE_LIMIT` orders from this account. */
  'too_many_orders',
] as const;
export const PLACE_ORDER_ISSUE_CODES = [...CART_ISSUE_CODES, ...ORDER_ISSUE_CODES] as const;
export type PlaceOrderIssueCode = (typeof PLACE_ORDER_ISSUE_CODES)[number];

/**
 * One problem with an order. `line` is the line's index in the order as sent, or -1 for the
 * whole order. The other fields come with some codes: `until` (item_sold_out), `section`
 * (not_available_now), `optionId` and `groupId` (option issues), `min`, `max` and `selected`
 * (too_few_options, too_many_options).
 */
export const PlaceOrderIssue = z.object({
  line: z
    .int()
    .min(-1)
    .max(MAX_CART_LINES - 1),
  code: z.enum(PLACE_ORDER_ISSUE_CODES),
  until: Timestamp.optional(),
  section: z.string().optional(),
  optionId: Uuid.optional(),
  groupId: Uuid.optional(),
  min: z.int().min(0).optional(),
  max: z.int().min(0).optional(),
  selected: z.int().min(0).optional(),
});
export type PlaceOrderIssue = z.infer<typeof PlaceOrderIssue>;

/** A line of a placed order as `place_order()` and `get_my_order()` return it. */
export const PlacedOrderItem = z.object({
  /** Null once the dish is deleted from the menu; the snapshots keep the line readable. */
  item_id: Uuid.nullable(),
  name_snapshot: z.string().min(1).max(120),
  variant_snapshot: VariantSnapshot.nullable(),
  modifiers_snapshot: ModifiersSnapshot,
  quantity: z.int().min(1).max(MAX_ITEM_QUANTITY),
  unit_price_cents: Cents,
  line_total_cents: z.int().min(0),
  /** In a group's round, guests read their own notes only, and the restaurant all of them. */
  notes: z.string().max(MAX_ITEM_NOTES_LENGTH).nullable(),
  /** There is a note, also when `notes` is left out. Missing before 0.2.26's migration. */
  has_note: z.boolean().optional(),
  /** Who had it, in a group's round: an id in `group.members`. Null or missing otherwise. */
  member_id: Uuid.nullish(),
  /** For everyone who was in the group when the round was sent. */
  for_everyone: z.boolean().optional(),
});
export type PlacedOrderItem = z.infer<typeof PlacedOrderItem>;

/** The group whose round an order is. */
export const PlacedOrderGroup = z.object({
  id: Uuid,
  /** Counts from 1. */
  round: z.int().min(1),
  /** The reader's member id. Null for the restaurant. */
  me: Uuid.nullable(),
  /** Whoever is the host now. Their phone rings when the round is ready. */
  host: Uuid,
  /** What the reader had of this round, before tax and tip. Null for nothing of it. */
  my_cents: z.int().min(0).nullable(),
  /** Who was in the group when the round was sent, in the order of their seats. */
  members: z.array(
    z.object({
      id: Uuid,
      /** Null once the guest's account is deleted. */
      first_name: z.string().nullable(),
      seat: z.int().min(0),
    }),
  ),
});
export type PlacedOrderGroup = z.infer<typeof PlacedOrderGroup>;

/** An order as its diner reads it: `place_order()`'s `order` and `get_my_order()`. */
export const PlacedOrder = z.object({
  id: Uuid,
  restaurant_id: Uuid,
  /** "Order #12": counts from 1 each day in the restaurant's time zone. */
  daily_number: z.int().min(1),
  status: z.enum(ORDER_STATUSES),
  channel: z.enum(ORDER_CHANNELS),
  table_label: z.string().max(MAX_TABLE_LABEL_LENGTH).nullable(),
  notes: z.string().max(MAX_ORDER_NOTES_LENGTH).nullable(),
  subtotal_cents: z.int().min(0).max(MAX_SUBTOTAL_CENTS),
  currency: CurrencyCode,
  cancel_reason: z.string().max(MAX_CANCEL_REASON_LENGTH).nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
  /** Null for an order of one guest. Missing before 0.2.26's migration. */
  group: PlacedOrderGroup.nullish(),
  /** In the order they were sent. */
  items: z.array(PlacedOrderItem),
});
export type PlacedOrder = z.infer<typeof PlacedOrder>;

/**
 * `place_order()`'s answer. `replayed` is true when the idempotency key was already used: the
 * answer is the order placed the first time, and nothing new was created. A refused order
 * lists every problem found, so the guest can fix them at once.
 */
export const PlaceOrderResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), replayed: z.boolean(), order: PlacedOrder }),
  z.object({ ok: z.literal(false), issues: z.array(PlaceOrderIssue).min(1) }),
]);
export type PlaceOrderResult = z.infer<typeof PlaceOrderResult>;

/**
 * What Realtime sends on the private channels `order:<order id>` (the diner) and
 * `orders:<restaurant id>` (the restaurant's staff) when an order is placed or changes. It
 * never holds the diner, the notes or the lines: read those with `get_my_order()` or the
 * tables.
 */
export const OrderBroadcast = z.object({
  operation: z.enum(['INSERT', 'UPDATE']),
  record: z.object({
    id: Uuid,
    restaurant_id: Uuid,
    daily_number: z.int().min(1),
    status: z.enum(ORDER_STATUSES),
    subtotal_cents: z.int().min(0).max(MAX_SUBTOTAL_CENTS),
    currency: CurrencyCode,
    table_label: z.string().max(MAX_TABLE_LABEL_LENGTH).nullable(),
    cancel_reason: z.string().max(MAX_CANCEL_REASON_LENGTH).nullable(),
    created_at: Timestamp,
    updated_at: Timestamp,
  }),
});
export type OrderBroadcast = z.infer<typeof OrderBroadcast>;

/** The Realtime topics of an order and of a restaurant's orders. */
export const orderTopic = (orderId: string): string => `order:${orderId}`;
export const restaurantOrdersTopic = (restaurantId: string): string => `orders:${restaurantId}`;
