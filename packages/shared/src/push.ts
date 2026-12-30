/**
 * What the server that sends notifications (apps/web/lib/push) and the app that shows them have
 * to agree on: the Android channels, the sound of an order that is ready, and the words.
 * `OrderPushData` and `RewardPushData` in `./schemas` are what a notification carries for the app to
 * open.
 */

import { formatCopy } from './copy/core';
import { pushEn } from './copy/push-en';

/**
 * The app's Android notification channels. The app creates them; a notification sent to one the
 * phone does not have is not shown at all. Ids never change: a renamed one is a new channel, and
 * Android lets nobody change the sound of one that exists.
 */
export const PUSH_CHANNELS = {
  orders: 'orders',
  /** Rings like a restaurant pager, also on a phone set to vibrate. */
  orderReady: 'order-ready',
  rewards: 'rewards',
  offers: 'offers',
} as const;
export type PushChannel = (typeof PUSH_CHANNELS)[keyof typeof PUSH_CHANNELS];

/**
 * The pager sound in the app, at most 30 seconds long, or an iPhone plays its usual sound instead.
 * Lowercase letters, digits and underscores only, as Android names its resources.
 */
export const ORDER_READY_SOUND = 'order_ready.wav';

/** The first app version with the `order-ready` channel and the sound. Older ones get `orders`. */
export const ORDER_READY_MIN_APP_VERSION = '0.6.0';

/** The steps of an order its guest is told about (`private.order_alerts.status`). */
export const ORDER_ALERT_STATUSES = ['accepted', 'ready', 'cancelled'] as const;
export type OrderAlertStatus = (typeof ORDER_ALERT_STATUSES)[number];

export function isOrderAlertStatus(status: string): status is OrderAlertStatus {
  return (ORDER_ALERT_STATUSES as readonly string[]).includes(status);
}

/** Whether a phone's app has the pager. False for a version that is missing or unreadable. */
export function hasOrderReadyPager(appVersion: string | null): boolean {
  const has = versionParts(appVersion);
  const needs = versionParts(ORDER_READY_MIN_APP_VERSION);
  if (has === null || needs === null) return false;
  for (const [index, need] of needs.entries()) {
    const part = has[index] ?? 0;
    if (part !== need) return part > need;
  }
  return true;
}

/** `0.5.11` as numbers, so that 0.5.11 comes after 0.5.9. */
function versionParts(version: string | null): number[] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '');
  return match === null ? null : match.slice(1).map(Number);
}

/** What a guest is reminded of about a reward they have (`begin_reward_reminders`). */
export const REWARD_REMINDERS = ['ready', 'expiring'] as const;
export type RewardReminderKind = (typeof REWARD_REMINDERS)[number];

export function isRewardReminder(kind: string): kind is RewardReminderKind {
  return (REWARD_REMINDERS as readonly string[]).includes(kind);
}

/** What a guest hears about a reward: the reminders, and that a birthday or win-back gift is there. */
export const REWARD_NEWS = [...REWARD_REMINDERS, 'birthday', 'winback'] as const;
export type RewardNews = (typeof REWARD_NEWS)[number];

/** What a notification about a reward says. `days` left counts calendar days: 0 is today. */
export function rewardReminderText(
  kind: RewardNews,
  about: {
    /** What the guest gets, such as "A free tiramisu". */
    readonly reward: string;
    readonly restaurant: string;
    readonly days: number;
    /** The last day it can be used, in words. */
    readonly date: string;
  },
): { title: string; body: string } {
  const { reward, restaurant, days, date } = about;
  if (kind !== 'expiring') {
    const { title, body } = pushEn.reward[kind];
    return {
      title: formatCopy(title, { restaurant }),
      body: formatCopy(body, { reward, restaurant, date }),
    };
  }
  const { today, tomorrow, later, body } = pushEn.reward.expiring;
  const title = days <= 0 ? today : days === 1 ? tomorrow : formatCopy(later, { days });
  return { title, body: formatCopy(body, { reward, restaurant }) };
}

/** What a notification about an order says. */
export function orderAlertText(
  status: OrderAlertStatus,
  order: { readonly restaurant: string; readonly number: number },
): { title: string; body: string } {
  const { title, body } = pushEn.order[status];
  return {
    title,
    body: formatCopy(body, { restaurant: order.restaurant, number: order.number }),
  };
}
