import 'server-only';

import type { PushChannel } from '@tekmadev/abar-shared/push';

/**
 * Sending notifications through Expo's push service, which hands them to Apple and Google
 * (https://docs.expo.dev/push-notifications/sending-notifications/). Expo answers with a ticket
 * per notification, and 15 minutes later with a receipt that says whether Apple or Google took it.
 *
 * A push token is as good as a phone's address: errors here never carry one, nor Expo's own
 * messages, which quote it.
 */

const API = 'https://exp.host/--/api/v2/push';
const TIMEOUT_MS = 10_000;
/** Waits before the second and the third try, when Expo is busy or does not answer. */
const RETRY_DELAYS_MS = [1_000, 4_000] as const;

/** What Expo takes in one request. */
export const MAX_PUSHES = 100;

/** The fields Abar uses, by the names Expo gives them. */
export interface ExpoPush {
  to: string;
  title: string;
  body: string;
  /** For the app, when the notification is tapped. */
  data: Readonly<Record<string, string | boolean | undefined>>;
  /** `default` may wait on an Android phone that is asleep. */
  priority: 'high' | 'default';
  /** Seconds after which it is not worth showing any more. */
  ttl: number;
  /** Android: the channel decides the sound and the vibration. */
  channelId: PushChannel;
  /** iPhone: a sound in the app, or the usual one. */
  sound: string;
  /** iPhone: `time-sensitive` also shows during a Focus. */
  interruptionLevel: 'active' | 'time-sensitive';
  /** A later notification with the same id takes the place of an earlier one (iPhone, Android). */
  collapseId: string;
  tag: string;
}

/** Expo took it (`id` is the ticket to ask the receipt of), or why not. */
export type PushTicket = { ok: true; id: string } | { ok: false; error: string };

export type PushReceipt = { ok: true } | { ok: false; error: string };

/** The app was deleted from the phone, or its notifications were turned off: stop sending. */
export const NOT_REGISTERED = 'DeviceNotRegistered';

export class ExpoPushError extends Error {
  override name = 'ExpoPushError';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Posts to Expo, trying again while it is busy. The answer's `data`. */
async function post(path: 'send' | 'getReceipts', body: unknown): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    let failure: string;
    try {
      const response = await fetch(`${API}/${path}`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        const answer: unknown = await response.json();
        return isObject(answer) ? answer.data : undefined;
      }
      failure = `answered ${String(response.status)}`;
      // Anything else is refused again the next time.
      if (response.status !== 429 && response.status < 500) {
        throw new ExpoPushError(`Expo's push service ${failure} to ${path}`);
      }
    } catch (error) {
      if (error instanceof ExpoPushError) throw error;
      failure = 'did not answer';
    }
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined) throw new ExpoPushError(`Expo's push service ${failure} to ${path}`);
    await wait(delay);
  }
}

/** `details.error` of a refused notification, such as `DeviceNotRegistered`. */
function errorCode(result: Record<string, unknown>): string {
  const code = isObject(result.details) ? result.details.error : undefined;
  return typeof code === 'string' && /^\w{1,60}$/.test(code) ? code : 'unknown';
}

/** Sends up to `MAX_PUSHES` notifications. One ticket each, in the same order. */
export async function sendPushes(pushes: readonly ExpoPush[]): Promise<PushTicket[]> {
  const data = await post('send', pushes);
  if (!Array.isArray(data) || data.length !== pushes.length) {
    throw new ExpoPushError("Expo's push service answered send with an unexpected result");
  }
  return data.map((ticket: unknown): PushTicket => {
    if (!isObject(ticket)) return { ok: false, error: 'unknown' };
    return ticket.status === 'ok' && typeof ticket.id === 'string'
      ? { ok: true, id: ticket.id }
      : { ok: false, error: errorCode(ticket) };
  });
}

/** The receipts Expo has for these tickets (1,000 at most), by ticket. Others are not ready yet. */
export async function readReceipts(ids: readonly string[]): Promise<Map<string, PushReceipt>> {
  const data = await post('getReceipts', { ids });
  if (!isObject(data)) {
    throw new ExpoPushError("Expo's push service answered getReceipts with an unexpected result");
  }
  const receipts = new Map<string, PushReceipt>();
  for (const id of ids) {
    const receipt = data[id];
    if (!isObject(receipt)) continue;
    receipts.set(
      id,
      receipt.status === 'ok' ? { ok: true } : { ok: false, error: errorCode(receipt) },
    );
  }
  return receipts;
}
