import { describe, expect, it } from 'vitest';

import {
  hasOrderReadyPager,
  isOrderAlertStatus,
  isRewardReminder,
  ORDER_ALERT_STATUSES,
  ORDER_READY_MIN_APP_VERSION,
  ORDER_READY_SOUND,
  orderAlertText,
  REWARD_NEWS,
  rewardReminderText,
} from './push';
import { ORDER_STATUSES, OrderPushData, RewardPushData } from './schemas';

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

describe('reminders about a reward', () => {
  const about = {
    reward: 'A free tiramisu',
    restaurant: 'Bella Casa',
    days: 7,
    date: 'January 20, 2027',
  };

  it('say that a gift can be used, and until when', () => {
    expect(rewardReminderText('ready', about)).toEqual({
      title: 'Your gift is ready',
      body: 'A free tiramisu at Bella Casa. Use it by January 20, 2027.',
    });
  });

  it('say that a birthday gift is there', () => {
    expect(rewardReminderText('birthday', about)).toEqual({
      title: 'A treat for your birthday',
      body: 'A free tiramisu at Bella Casa. Use it by January 20, 2027.',
    });
  });

  it('say that a restaurant misses a guest, and what it has for them', () => {
    expect(rewardReminderText('winback', about)).toEqual({
      title: 'We miss you at Bella Casa',
      body: 'A free tiramisu, for your next visit. Use it by January 20, 2027.',
    });
  });

  it.each([
    [7, 'Your reward ends in 7 days'],
    [2, 'Your reward ends in 2 days'],
    [1, 'Your reward ends tomorrow'],
    [0, 'Your reward ends today'],
  ])('say that a reward ends, with %i days left', (days, title) => {
    expect(rewardReminderText('expiring', { ...about, days })).toEqual({
      title,
      body: 'A free tiramisu at Bella Casa',
    });
  });

  it('are reminders only of a reward that is ready or about to end', () => {
    expect(REWARD_NEWS.filter(isRewardReminder)).toEqual(['ready', 'expiring']);
  });

  it('leave a name that looks like a placeholder alone', () => {
    expect(rewardReminderText('expiring', { ...about, reward: '{restaurant}' }).body).toBe(
      '{restaurant} at Bella Casa',
    );
  });

  it('fit a title on a locked phone', () => {
    for (const kind of REWARD_NEWS) {
      expect(rewardReminderText(kind, { ...about, days: 30 }).title.length).toBeLessThan(40);
    }
  });
});

describe('RewardPushData', () => {
  const data = {
    type: 'reward',
    reward_id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
    reminder: 'expiring',
  };

  it('reads what the server sends, and lets later additions through', () => {
    expect(RewardPushData.parse(data)).toEqual(data);
    expect(RewardPushData.safeParse({ ...data, later: 1 }).success).toBe(true);
  });

  it('refuses anything else', () => {
    expect(RewardPushData.safeParse({ ...data, type: 'order' }).success).toBe(false);
    expect(RewardPushData.safeParse({ ...data, reward_id: '12' }).success).toBe(false);
    expect(RewardPushData.safeParse({ ...data, reminder: 'birthday' }).success).toBe(false);
  });
});
