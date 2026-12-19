import { describe, expect, it } from 'vitest';

import {
  hasOrderReadyPager,
  isOrderAlertStatus,
  ORDER_ALERT_STATUSES,
  ORDER_READY_MIN_APP_VERSION,
  ORDER_READY_SOUND,
  orderAlertText,
} from './push';
import { ORDER_STATUSES, OrderPushData } from './schemas';

describe('the steps a guest is told about', () => {
  it('are accepted, ready and cancelled', () => {
    expect(ORDER_STATUSES.filter(isOrderAlertStatus)).toEqual([...ORDER_ALERT_STATUSES]);
    expect(isOrderAlertStatus('new')).toBe(false);
    expect(isOrderAlertStatus('served')).toBe(false);
  });

  it('say which restaurant and which order', () => {
    const order = { restaurant: 'Bella Casa', number: 12 };
    expect(orderAlertText('accepted', order)).toEqual({
      title: 'Your order is being made',
      body: 'Bella Casa, order #12',
    });
    expect(orderAlertText('ready', order)).toEqual({
      title: 'Your order is ready',
      body: 'Bella Casa, order #12',
    });
    expect(orderAlertText('cancelled', order)).toEqual({
      title: 'Your order was cancelled',
      body: 'Bella Casa, order #12. Open Abar to see why.',
    });
  });

  it('leaves a name that looks like a placeholder alone', () => {
    expect(orderAlertText('ready', { restaurant: '{number}', number: 3 }).body).toBe(
      '{number}, order #3',
    );
  });

  it('fits a title on a locked phone', () => {
    for (const status of ORDER_ALERT_STATUSES) {
      expect(orderAlertText(status, { restaurant: 'A', number: 1 }).title.length).toBeLessThan(40);
    }
  });
});

describe('phones with the pager', () => {
  it.each(['0.6.0', '0.6.1', '0.10.0', '1.0.0', '0.6.0-beta.1', ORDER_READY_MIN_APP_VERSION])(
    'has it in %s',
    (version) => {
      expect(hasOrderReadyPager(version)).toBe(true);
    },
  );

  it.each(['0.5.11', '0.5.99', '0.0.1', '', 'six', '0.6', null])('not in %s', (version) => {
    expect(hasOrderReadyPager(version)).toBe(false);
  });

  it('names the sound as Android allows', () => {
    expect(ORDER_READY_SOUND).toMatch(/^[a-z0-9_]+\.wav$/);
  });
});

describe('OrderPushData', () => {
  const data = {
    type: 'order',
    order_id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
    status: 'ready',
  };

  it('reads what the server sends, and lets later additions through', () => {
    expect(OrderPushData.parse(data)).toEqual(data);
    expect(OrderPushData.parse({ ...data, rings: false })).toEqual({ ...data, rings: false });
    expect(OrderPushData.safeParse({ ...data, later: 1 }).success).toBe(true);
  });

  it('refuses anything else', () => {
    expect(OrderPushData.safeParse({ ...data, type: 'reward' }).success).toBe(false);
    expect(OrderPushData.safeParse({ ...data, order_id: '12' }).success).toBe(false);
    expect(OrderPushData.safeParse({ ...data, status: 'served' }).success).toBe(false);
  });
});
