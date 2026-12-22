import type { OrderPerks, PlacedOrder } from '@tekmadev/abar-shared/schemas';

/** A fictional order at Bella Casa, as `place_order()` and `get_my_order()` return it. */
export function fakeOrder(overrides: Partial<PlacedOrder> = {}): PlacedOrder {
  return {
    id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
    restaurant_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    daily_number: 12,
    status: 'new',
    channel: 'web',
    table_label: '12',
    notes: null,
    subtotal_cents: 4600,
    currency: 'CAD',
    cancel_reason: null,
    created_at: '2026-12-16T23:30:00Z',
    updated_at: '2026-12-16T23:30:00Z',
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
        quantity: 1,
        unit_price_cents: 2400,
        line_total_cents: 2400,
        notes: null,
      },
      {
        item_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d',
        name_snapshot: 'Tiramisu',
        variant_snapshot: null,
        modifiers_snapshot: [],
        quantity: 2,
        unit_price_cents: 1100,
        line_total_cents: 2200,
        notes: null,
      },
    ],
    ...overrides,
  };
}

/** A made-up checkout attempt id, for `PlaceOrderInput.idempotencyKey`. */
export const CHECKOUT_ATTEMPT = '8b9c0d1e-2f3a-4b4c-8d5e-6f7a8b9c0d1e';

/** What a first order at Bella Casa gives a guest who ordered without an account. */
export function fakeOrderPerks(overrides: Partial<OrderPerks> = {}): OrderPerks {
  return {
    needs: 'sign_up',
    gift: {
      state: 'offered',
      title: 'Welcome to Bella Casa',
      reward_description: 'A free tiramisu',
      reward_id: null,
    },
    points: {
      state: 'offered',
      points: 460,
      points_balance: 0,
      reward: { title: 'Free espresso', points_price: 1000 },
    },
    ...overrides,
  };
}
