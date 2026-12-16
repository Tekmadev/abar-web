import { describe, expect, it } from 'vitest';

import { ORDER_STATUSES } from '../schemas/orders';
import {
  canTransition,
  dinerOrderStep,
  isActiveOrder,
  kitchenNextStep,
  kitchenOrderStage,
  ORDER_TRANSITIONS,
} from './orders';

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

  it('shows diners four steps, with an accepted order being made', () => {
    expect(ORDER_STATUSES.map(dinerOrderStep)).toEqual([
      'received',
      'preparing',
      'preparing',
      'ready',
      'served',
      'cancelled',
    ]);
  });

  it('labels orders on the Orders screen the same way', () => {
    expect(ORDER_STATUSES.map(kitchenOrderStage)).toEqual([
      'new',
      'preparing',
      'preparing',
      'ready',
      'served',
      'cancelled',
    ]);
  });

  it('offers one next step per active order, always one the order can take', () => {
    expect(kitchenNextStep('new')).toEqual({ action: 'accept', to: 'accepted' });
    expect(kitchenNextStep('accepted')).toEqual({ action: 'markReady', to: 'ready' });
    expect(kitchenNextStep('preparing')).toEqual({ action: 'markReady', to: 'ready' });
    expect(kitchenNextStep('ready')).toEqual({ action: 'served', to: 'served' });
    for (const status of ORDER_STATUSES) {
      const step = kitchenNextStep(status);
      expect(step === null).toBe(!isActiveOrder(status));
      if (step !== null) expect(canTransition(status, step.to)).toBe(true);
    }
  });
});
