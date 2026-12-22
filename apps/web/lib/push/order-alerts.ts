import 'server-only';

import {
  hasOrderReadyPager,
  isOrderAlertStatus,
  ORDER_READY_SOUND,
  orderAlertText,
  PUSH_CHANNELS,
} from '@tekmadev/abar-shared/push';
import type { OrderPushData } from '@tekmadev/abar-shared/schemas';

import { reportServerError } from '@/lib/report-server-error';

import { beginOrderAlert, canSendPushes, type OrderAlert, PushNotReadyError } from './database';
import { deliver, readDueReceipts } from './deliver';
import type { ExpoPush } from './expo';

/**
 * Telling a guest's phone how their order is going: accepted, ready or cancelled. The one that is
 * ready rings like a restaurant pager on phones whose app can (`hasOrderReadyPager`). In a group
 * only the host's phone rings; the others get an ordinary notification.
 */

const AREA = 'order-alerts';

/** An hour later, the guest has long heard it from their server. */
const TTL_SECONDS = 60 * 60;

/** One notification per phone. */
export function orderPushes(alert: OrderAlert): ExpoPush[] {
  const { order_id, status } = alert;
  const ready = status === 'ready';
  // Each step takes the place of the one before, on the phone too.
  const replaces = `order-${order_id}`;
  return alert.phones.map((phone) => {
    const urgent = ready && phone.pager;
    const pager = urgent && hasOrderReadyPager(phone.app_version);
    const data: OrderPushData = { type: 'order', order_id, status, rings: urgent };
    return {
      to: phone.token,
      ...orderAlertText(status, {
        restaurant: alert.restaurant_name,
        number: alert.daily_number,
      }),
      data,
      priority: 'high',
      ttl: TTL_SECONDS,
      channelId: pager ? PUSH_CHANNELS.orderReady : PUSH_CHANNELS.orders,
      sound: pager ? ORDER_READY_SOUND : 'default',
      interruptionLevel: urgent ? 'time-sensitive' : 'active',
      collapseId: replaces,
      tag: replaces,
    };
  });
}

async function tell(orderId: string, status: OrderAlert['status']): Promise<void> {
  const alert = await beginOrderAlert(orderId, status);
  if (alert === null) return;
  const pushes = orderPushes(alert);
  const { problem } = await deliver(
    alert.phones.flatMap(({ id }, index) => {
      const push = pushes[index];
      return push === undefined ? [] : [{ phoneId: id, push }];
    }),
  );
  if (problem !== null) throw problem;
}

/**
 * Run after an Orders screen moved an order (`after()`), so the kitchen never waits for it. Does
 * nothing for a step guests are not told about. Never throws: what goes wrong is reported.
 */
export async function sendOrderAlert(orderId: string, status: string): Promise<void> {
  if (!isOrderAlertStatus(status) || !canSendPushes()) return;
  for (const step of [() => tell(orderId, status), readDueReceipts]) {
    try {
      await step();
    } catch (error) {
      if (error instanceof PushNotReadyError) return;
      await reportServerError(error, AREA);
    }
  }
}
