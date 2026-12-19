import type { BoardGroup, PlacedOrder } from '@tekmadev/abar-shared/schemas';

import { fakeOrder } from './order-fixture';

/** Friends at table 12 of Bella Casa, fictional: Maya is the host, and two are called Sam. */
export const GROUP_GUESTS = {
  maya: '7a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d',
  sam: '7a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3e',
  sam2: '7a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3f',
  leo: '7a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c40',
} as const;

const GROUP_ID = '8b2c3d4e-5f6a-4b7c-9d8e-9f0a1b2c3d4e';

/** A group on the board, as `get_orders_board()` returns it: Sam has paid, Leo had nothing. */
export function fakeBoardGroup(overrides: Partial<BoardGroup> = {}): BoardGroup {
  return {
    id: GROUP_ID,
    status: 'open',
    started_at: '2026-12-17T00:34:00Z',
    table_label: '12',
    host: GROUP_GUESTS.maya,
    members: [
      { id: GROUP_GUESTS.maya, first_name: 'Maya', seat: 0, status: 'in', ready: false },
      { id: GROUP_GUESTS.sam, first_name: 'Sam', seat: 1, status: 'in', ready: false },
      { id: GROUP_GUESTS.sam2, first_name: 'Sam', seat: 2, status: 'left', ready: false },
      { id: GROUP_GUESTS.leo, first_name: 'Leo', seat: 3, status: 'in', ready: false },
    ],
    rounds: [
      {
        order_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
        round: 1,
        daily_number: 12,
        status: 'served',
        subtotal_cents: 6800,
        created_at: '2026-12-17T00:40:00Z',
      },
      {
        order_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e70',
        round: 2,
        daily_number: 15,
        status: 'cancelled',
        subtotal_cents: 900,
        created_at: '2026-12-17T01:02:00Z',
      },
    ],
    bill: {
      split: 'own',
      subtotal_cents: 6800,
      total_cents: null,
      parts: [
        { member_id: GROUP_GUESTS.maya, cents: 2400, paid_cents: 0 },
        { member_id: GROUP_GUESTS.sam, cents: 2200, paid_cents: 2200 },
        { member_id: GROUP_GUESTS.sam2, cents: 2200, paid_cents: 0 },
        { member_id: GROUP_GUESTS.leo, cents: 0, paid_cents: 0 },
      ],
    },
    ...overrides,
  };
}

/** The first round of that group as the kitchen gets it: a pizza for Sam, tiramisu for all. */
export function fakeRound(overrides: Partial<PlacedOrder> = {}): PlacedOrder {
  const order = fakeOrder();
  const [pizza, tiramisu] = order.items;
  if (!pizza || !tiramisu) throw new Error('fakeOrder has two dishes');
  return {
    ...order,
    channel: 'app',
    group: {
      id: GROUP_ID,
      round: 1,
      me: null,
      host: GROUP_GUESTS.maya,
      my_cents: null,
      members: [
        { id: GROUP_GUESTS.maya, first_name: 'Maya', seat: 0 },
        { id: GROUP_GUESTS.sam, first_name: 'Sam', seat: 1 },
        { id: GROUP_GUESTS.sam2, first_name: 'Sam', seat: 2 },
      ],
    },
    items: [
      { ...pizza, member_id: GROUP_GUESTS.sam2, for_everyone: false },
      { ...tiramisu, member_id: GROUP_GUESTS.maya, for_everyone: true },
    ],
    ...overrides,
  };
}
