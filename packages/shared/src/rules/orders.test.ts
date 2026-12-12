import { describe, expect, it } from 'vitest';

import { ORDER_STATUSES } from '../schemas/orders';
import { canTransition, dinerOrderStep, isActiveOrder, ORDER_TRANSITIONS } from './orders';

describe('order status', () => {
  it('moves forward only', () => {
    expect(canTransition('new', 'accepted')).toBe(true);
    expect(canTransition('accepted', 'ready')).toBe(true);
    expect(canTransition('ready', 'served')).toBe(true);
    expect(canTransition('ready', 'preparing')).toBe(false);
    expect(canTransition('new', 'served')).toBe(false);
    expect(canTransition('served', 'cancelled')).toBe(false);
  });

  it('can be cancelled until it is served', () => {
    for (const status of ORDER_STATUSES) {
      expect(canTransition(status, 'cancelled')).toBe(isActiveOrder(status));
    }
    expect(ORDER_TRANSITIONS.cancelled).toEqual([]);
  });

  it('shows diners four steps', () => {
    expect(ORDER_STATUSES.map(dinerOrderStep)).toEqual([
      'received',
      'received',
      'preparing',
      'ready',
      'served',
      'cancelled',
    ]);
  });
});
