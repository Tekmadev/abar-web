import type { OrderStatus } from '../db';

/**
 * The order status machine. The database trigger `check_order_change` enforces the same
 * transitions; `src/db/schema-sync.test.ts` keeps the two in step.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  new: ['accepted', 'cancelled'],
  accepted: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** Orders still on the Orders screen's Active tab. */
export function isActiveOrder(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status].length > 0;
}

/** The steps a diner sees. `new` and `accepted` both read as "Received". */
export type DinerOrderStep = 'received' | 'preparing' | 'ready' | 'served' | 'cancelled';

export function dinerOrderStep(status: OrderStatus): DinerOrderStep {
  return status === 'new' || status === 'accepted' ? 'received' : status;
}
