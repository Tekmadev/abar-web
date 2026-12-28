import 'server-only';

import {
  ORDER_ALERT_STATUSES,
  type OrderAlertStatus,
  REWARD_NEWS,
} from '@tekmadev/abar-shared/push';
import { PUSH_PLATFORMS, Uuid } from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { publicEnv } from '@/lib/env/public';
import { serverEnv } from '@/lib/env/server';

/**
 * The database's side of notifications (docs/DATA_MODEL.md, "Order alerts" and
 * "Reminders"): functions only server code may call, with the secret key, which travels in the
 * `apikey` header alone (as lib/leads/store.ts explains). Errors carry the function and a status,
 * never what it answered: push tokens are in there.
 */

const TIMEOUT_MS = 10_000;

export class PushDatabaseError extends Error {
  override name = 'PushDatabaseError';
}

/**
 * The migration is not in the database yet. The site is deployed before Shajeed approves the
 * migration (docs/RUNBOOK.md), so for a while nothing can be sent, and that is no error.
 */
export class PushNotReadyError extends PushDatabaseError {
  override name = 'PushNotReadyError';
}

/** Whether this server can send: previews and development have no secret key. */
export function canSendPushes(): boolean {
  return (
    publicEnv.NEXT_PUBLIC_SUPABASE_URL !== undefined && serverEnv.SUPABASE_SECRET_KEY !== undefined
  );
}

async function call<T>(name: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = serverEnv.SUPABASE_SECRET_KEY;
  if (url === undefined || secretKey === undefined) {
    throw new PushDatabaseError(`${name} needs the Supabase URL and secret key`);
  }
  let response: Response;
  try {
    response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: secretKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new PushDatabaseError(`${name} did not answer`);
  }
  if (response.status === 404) throw new PushNotReadyError(`${name} is not in the database yet`);
  if (!response.ok) throw new PushDatabaseError(`${name} answered ${String(response.status)}`);
  // A function that returns nothing answers with an empty body.
  const answer: unknown =
    response.status === 204 ? null : await response.json().catch(() => undefined);
  const parsed = schema.safeParse(answer);
  if (!parsed.success) throw new PushDatabaseError(`${name} answered with an unexpected result`);
  return parsed.data;
}

const OrderAlert = z.object({
  order_id: Uuid,
  status: z.enum(ORDER_ALERT_STATUSES),
  daily_number: z.int().min(1),
  restaurant_name: z.string().min(1),
  phones: z
    .array(
      z.object({
        id: Uuid,
        token: z.string().min(1),
        platform: z.enum(PUSH_PLATFORMS),
        app_version: z.string().nullable(),
        // Whether it may ring when the order is ready: in a group only the host's phones do.
        // Missing before the group orders migration, when every phone did.
        pager: z.boolean().default(true),
      }),
    )
    .min(1),
});

/** The phones to tell about an order, and what to say. */
export type OrderAlert = z.infer<typeof OrderAlert>;

/** Null when there is nobody to tell, or somebody else already does. Answers once per step. */
export function beginOrderAlert(
  orderId: string,
  status: OrderAlertStatus,
): Promise<OrderAlert | null> {
  return call(
    'begin_order_alert',
    { p_order_id: orderId, p_status: status },
    OrderAlert.nullable(),
  );
}

const RewardReminder = z.object({
  id: Uuid,
  kind: z.enum(REWARD_NEWS),
  reward_id: Uuid,
  title: z.string().min(1),
  reward_description: z.string(),
  /** Null for a gift, which is named by its description. */
  points_spent: z.int().nullable(),
  restaurant_name: z.string().min(1),
  timezone: z.string().min(1),
  expires_at: z.string().min(1),
  /** Calendar days where the restaurant is. 0 is today. */
  days_left: z.int().min(0),
  phones: z.array(z.object({ id: Uuid, token: z.string().min(1) })).min(1),
});

/** One thing to tell about a reward, for every phone of its guest. */
export type RewardReminder = z.infer<typeof RewardReminder>;

/**
 * Gives the birthday gifts that are due, `limit` at most, and says how many: fewer than asked when
 * none are left.
 */
export function giveBirthdayGifts(limit: number): Promise<number> {
  return call('give_birthday_gifts', { p_limit: limit }, z.int().min(0));
}

/** The same for the win-back gifts: guests who stayed away as long as the restaurant chose. */
export function giveWinbackGifts(limit: number): Promise<number> {
  return call('give_winback_gifts', { p_limit: limit }, z.int().min(0));
}

/** The next reminders to send, each answered once; empty when none are left. */
export function beginRewardReminders(limit: number): Promise<RewardReminder[]> {
  return call('begin_reward_reminders', { p_limit: limit }, z.array(RewardReminder));
}

/** Which reminders (by `id`) Expo took for a phone at least, and which for none. */
export async function finishRewardReminders(
  sent: readonly string[],
  failed: readonly string[],
): Promise<void> {
  await call('finish_reward_reminders', { p_sent: sent, p_failed: failed }, z.null());
}

/** Keeps the tickets to read the receipts of, and stops sending to phones without the app. */
export async function recordPushTickets(
  tickets: readonly { ticketId: string; phoneId: string }[],
  unregisteredPhoneIds: readonly string[],
): Promise<void> {
  await call(
    'record_push_tickets',
    {
      p_tickets: tickets.map(({ ticketId, phoneId }) => ({
        ticket_id: ticketId,
        push_token_id: phoneId,
      })),
      p_unregistered: unregisteredPhoneIds,
    },
    z.null(),
  );
}

/** Tickets sent more than 15 minutes ago whose receipts nobody has read. */
export function getDuePushTickets(): Promise<string[]> {
  return call('get_due_push_tickets', {}, z.array(z.string()));
}

export async function finishPushTickets(
  checked: readonly string[],
  unregistered: readonly string[],
): Promise<void> {
  await call('finish_push_tickets', { p_checked: checked, p_unregistered: unregistered }, z.null());
}
