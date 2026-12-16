import type { PlacedOrder } from '@tekmadev/abar-shared/schemas';

// Fictional orders at Bella Casa for the component gallery (dev only).

/** The gallery's "now": the orders below are 0 to 40 minutes old. */
export const EXAMPLE_ORDERS_NOW = Date.parse('2026-12-18T01:16:00Z');

const minutesAgo = (minutes: number) =>
  new Date(EXAMPLE_ORDERS_NOW - minutes * 60_000).toISOString();

const BASE: PlacedOrder = {
  id: '0d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f3a',
  restaurant_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  daily_number: 41,
  status: 'new',
  channel: 'web',
  table_label: '12',
  notes: null,
  subtotal_cents: 6800,
  currency: 'CAD',
  cancel_reason: null,
  created_at: minutesAgo(0),
  updated_at: minutesAgo(0),
  items: [
    {
      item_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
      name_snapshot: 'Margherita',
      variant_snapshot: {
        id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
        name: 'Large',
        price_cents: 2200,
      },
      modifiers_snapshot: [
        {
          group_id: '4e5f6a7b-8c9d-4e0f-8a1b-2c3d4e5f6a7b',
          group: 'Toppings',
          option_id: '5f6a7b8c-9d0e-4f1a-8b2c-3d4e5f6a7b8c',
          name: 'Mushrooms',
          price_delta_cents: 200,
          free: false,
        },
      ],
      quantity: 2,
      unit_price_cents: 2400,
      line_total_cents: 4800,
      notes: 'One without basil',
    },
    {
      item_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d',
      name_snapshot: 'Tiramisu',
      variant_snapshot: null,
      modifiers_snapshot: [],
      quantity: 1,
      unit_price_cents: 1100,
      line_total_cents: 1100,
      notes: null,
    },
  ],
};

const order = (overrides: Partial<PlacedOrder>): PlacedOrder => ({ ...BASE, ...overrides });

export const EXAMPLE_ORDERS = {
  fresh: order({ notes: 'Birthday at this table, please bring the dessert with a candle.' }),
  preparing: order({
    id: '1e2f3a4b-5c6d-4e7f-8a8b-9c0d1e2f3a4b',
    daily_number: 40,
    status: 'accepted',
    table_label: null,
    created_at: minutesAgo(6),
    items: BASE.items.slice(1),
  }),
  ready: order({
    id: '2f3a4b5c-6d7e-4f8a-8b9c-0d1e2f3a4b5c',
    daily_number: 38,
    status: 'ready',
    table_label: '4',
    created_at: minutesAgo(18),
  }),
  served: order({
    id: '3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d',
    daily_number: 35,
    status: 'served',
    table_label: '7',
    created_at: minutesAgo(40),
  }),
  cancelled: order({
    id: '4b5c6d7e-8f9a-4b0c-8d1e-2f3a4b5c6d7e',
    daily_number: 36,
    status: 'cancelled',
    table_label: '2',
    cancel_reason: 'Sorry, that dish just sold out.',
    created_at: minutesAgo(32),
  }),
} satisfies Record<string, PlacedOrder>;
