import 'server-only';

import {
  finishPushTickets,
  getDuePushTickets,
  PushDatabaseError,
  recordPushTickets,
} from './database';
import {
  type ExpoPush,
  ExpoPushError,
  MAX_PUSHES,
  NOT_REGISTERED,
  readReceipts,
  sendPushes,
} from './expo';

/**
 * What every kind of notification needs around sending: keeping Expo's tickets, reading their
 * receipts later, and no longer telling phones that lost the app.
 */

/** A notification, and the phone (`push_tokens.id`) it is for. */
export interface Delivery {
  readonly phoneId: string;
  readonly push: ExpoPush;
}

/** Names what went wrong for some phones, without saying which. */
function refusals(what: string, errors: readonly string[], total: number): ExpoPushError | null {
  const worth = errors.filter((error) => error !== NOT_REGISTERED);
  if (worth.length === 0) return null;
  const codes = [...new Set(worth)].sort().join(', ');
  return new ExpoPushError(`${String(worth.length)} of ${String(total)} ${what}: ${codes}`);
}

/**
 * Sends up to `MAX_PUSHES` notifications. Answers which of them Expo took, in the same order, and
 * what is worth reporting; throws when Expo took none because it did not answer.
 */
export async function deliver(
  deliveries: readonly Delivery[],
): Promise<{ taken: boolean[]; problem: Error | null }> {
  if (deliveries.length > MAX_PUSHES) {
    throw new ExpoPushError(`Expo takes ${String(MAX_PUSHES)} notifications at a time`);
  }
  const tickets = await sendPushes(deliveries.map(({ push }) => push));
  const kept: { ticketId: string; phoneId: string }[] = [];
  const unregistered: string[] = [];
  const errors: string[] = [];
  for (const [index, { phoneId }] of deliveries.entries()) {
    const ticket = tickets[index];
    if (ticket === undefined) continue;
    if (ticket.ok) {
      kept.push({ ticketId: ticket.id, phoneId });
      continue;
    }
    errors.push(ticket.error);
    if (ticket.error === NOT_REGISTERED) unregistered.push(phoneId);
  }
  const taken = tickets.map((ticket) => ticket.ok);
  try {
    await recordPushTickets(kept, unregistered);
  } catch (error) {
    if (!(error instanceof PushDatabaseError)) throw error;
    // The notifications went out all the same.
    return { taken, problem: error };
  }
  return {
    taken,
    problem: refusals('notifications were refused by Expo', errors, tickets.length),
  };
}

/** Reads the receipts of earlier notifications, to stop sending to phones without the app. */
export async function readDueReceipts(): Promise<void> {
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
