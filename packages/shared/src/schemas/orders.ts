import { z } from 'zod';

import { MAX_ITEM_QUANTITY } from '../constants';
import { Cents, PriceDeltaCents, Uuid } from './common';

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
