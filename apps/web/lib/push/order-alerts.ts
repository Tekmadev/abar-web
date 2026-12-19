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

import {
  beginOrderAlert,
  canSendPushes,
  finishPushTickets,
  getDuePushTickets,
  type OrderAlert,
  PushNotReadyError,
  recordPushTickets,
} from './database';
import { type ExpoPush, ExpoPushError, NOT_REGISTERED, readReceipts, sendPushes } from './expo';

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

/** Names what went wrong for some phones, without saying which. */
function refusals(what: string, errors: readonly string[], total: number): ExpoPushError | null {
  const worth = errors.filter((error) => error !== NOT_REGISTERED);
  if (worth.length === 0) return null;
  const codes = [...new Set(worth)].sort().join(', ');
  return new ExpoPushError(`${String(worth.length)} of ${String(total)} ${what}: ${codes}`);
}

async function tell(orderId: string, status: OrderAlert['status']): Promise<void> {
  const alert = await beginOrderAlert(orderId, status);
  if (alert === null) return;
  const tickets = await sendPushes(orderPushes(alert));

  const taken: { ticketId: string; phoneId: string }[] = [];
  const unregistered: string[] = [];
  const errors: string[] = [];
  for (const [index, phone] of alert.phones.entries()) {
    const ticket = tickets[index];
    if (ticket === undefined) continue;
    if (ticket.ok) {
      taken.push({ ticketId: ticket.id, phoneId: phone.id });
      continue;
    }
    errors.push(ticket.error);
    if (ticket.error === NOT_REGISTERED) unregistered.push(phone.id);
  }
  await recordPushTickets(taken, unregistered);
  const problem = refusals('notifications were refused by Expo', errors, tickets.length);
  if (problem !== null) throw problem;
}

/** Reads the receipts of earlier notifications, to stop sending to phones without the app. */
async function readDueReceipts(): Promise<void> {
  const due = await getDuePushTickets();
  if (due.length === 0) return;
  const receipts = await readReceipts(due);
  const unregistered: string[] = [];
  const errors: string[] = [];
  for (const [ticket, receipt] of receipts) {
    if (receipt.ok) continue;
    errors.push(receipt.error);
    if (receipt.error === NOT_REGISTERED) unregistered.push(ticket);
  }
  await finishPushTickets([...receipts.keys()], unregistered);
  const problem = refusals('notifications did not reach Apple or Google', errors, receipts.size);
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
