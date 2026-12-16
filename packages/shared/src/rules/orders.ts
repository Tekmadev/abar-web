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

/**
 * The steps a diner sees. An order the kitchen has accepted is being made: the Orders screen's
 * one tap ("Accept") moves it on for the diner too.
 */
export type DinerOrderStep = 'received' | 'preparing' | 'ready' | 'served' | 'cancelled';

export function dinerOrderStep(status: OrderStatus): DinerOrderStep {
  if (status === 'new') return 'received';
  return status === 'accepted' ? 'preparing' : status;
}

/** How the Orders screen labels an order: accepted orders are being prepared. */
export type KitchenOrderStage = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';

export function kitchenOrderStage(status: OrderStatus): KitchenOrderStage {
  return status === 'accepted' ? 'preparing' : status;
}

/** The one button on an order card, and the status it moves the order to. */
export type KitchenAction = 'accept' | 'markReady' | 'served';

export interface KitchenStep {
  action: KitchenAction;
  to: OrderStatus;
}

/** The next step the Orders screen offers for an order, or null when it is finished. */
export function kitchenNextStep(status: OrderStatus): KitchenStep | null {
  switch (status) {
    case 'new':
      return { action: 'accept', to: 'accepted' };
    case 'accepted':
    case 'preparing':
      return { action: 'markReady', to: 'ready' };
    case 'ready':
      return { action: 'served', to: 'served' };
    default:
      return null;
  }
}
