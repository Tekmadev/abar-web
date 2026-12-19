import type { ManagedRestaurant, OrdersBoard } from '@tekmadev/abar-shared/schemas';

import { fakeOrder } from './order-fixture';

/** Bella Casa's Orders screen, fictional, as `get_orders_board()` returns it. */
export const BOARD_SERVER_TIME = '2026-12-17T01:16:00Z';

export function fakeBoard(overrides: Partial<OrdersBoard> = {}): OrdersBoard {
  return {
    restaurant: {
      id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      slug: 'bella-casa',
      name: 'Bella Casa',
      logo_path: null,
      theme: null,
      timezone: 'America/Toronto',
      currency: 'CAD',
    },
    device: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', label: 'Kitchen' },
    active: [fakeOrder({ created_at: '2026-12-17T01:13:00Z' })],
    done: [],
    done_count: 0,
    groups: [],
    server_time: BOARD_SERVER_TIME,
    ...overrides,
  };
}

/** A restaurant the signed-in owner runs, as `get_managed_restaurants()` returns it. */
export function fakeManagedRestaurant(
  overrides: Partial<ManagedRestaurant> = {},
): ManagedRestaurant {
  return {
    id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    slug: 'bella-casa',
    name: 'Bella Casa',
    status: 'live',
    logo_path: null,
    role: 'owner',
    ...overrides,
  };
}

/** A made-up pairing code, as `start_device_pairing()` gives it (64 hex characters). */
export const PAIRING_CODE = 'ab'.repeat(32);
