import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

import { isDatabaseUnavailable, type LeadStore } from './store';

/**
 * The daily keep-alive job (app/api/cron/keep-alive), with its dependencies passed in so it can
 * be tested without a network. A free Supabase project pauses after about a week without
 * activity; once a day, a Vercel cron job calls this, and it runs one real query
 * (`lead_keep_alive()`) through PostgREST. Supabase does not promise that this prevents pausing:
 * the lead form also emails every lead, and docs/RUNBOOK.md says how to resume a paused project.
 *
 * - Form, menu chat and menu import all switched off: 404, and nothing else happens.
 * - No `Authorization: Bearer <CRON_SECRET>`, or a wrong one: 401, before any database call.
 * - Database answered: 200, after the menu chat's upkeep (lib/chat/upkeep.ts) and the menu import's
 *   (lib/menu-import/upkeep.ts), which report their own failures and do not change the answer.
 * - Database unreachable (no answer, timeout, HTTP 5xx such as 540 when paused): 503, reported.
 *   Any other failure: 500, reported. Vercel does not retry; the next run is a day later.
 *
 * The answer never says how many leads there are, and the reports carry no personal data.
 */

export interface KeepAliveDeps {
  /** ABAR_LEAD_FORM, ABAR_MENU_CHAT or ABAR_MENU_IMPORT */
  enabled: boolean;
  /** CRON_SECRET */
  cronSecret: string | undefined;
  /** The lead store, or `undefined` when its settings are missing. */
  store: Pick<LeadStore, 'keepAlive'> | undefined;
  /** What the menu chat and the menu import need done once a day. Never throws. */
  upkeep: () => Promise<void>;
  /** Reports a failure (Sentry) and waits until it is sent. */
  reportError: (error: unknown) => Promise<void>;
}

export class KeepAliveConfigError extends Error {
  override name = 'KeepAliveConfigError';
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * Whether the `Authorization` header is `Bearer <secret>`. Compares SHA-256 digests in constant
 * time, so neither the secret's length nor how much of it matched shows in the response time.
 */
export function isCronAuthorized(header: string | null, secret: string): boolean {
  if (header === null) return false;
  return timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
}

function answer(status: number, body: { status: string }): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function keepAlive(
  authorization: string | null,
  { enabled, cronSecret, store, upkeep, reportError }: KeepAliveDeps,
): Promise<Response> {
  if (!enabled) return answer(404, { status: 'not_found' });

  if (cronSecret === undefined) {
    // The build refuses the form, the chat and the import without CRON_SECRET; reaching this means the runtime differs.
    await reportError(new KeepAliveConfigError('The daily job is on but CRON_SECRET is missing'));
    return answer(401, { status: 'unauthorized' });
  }
  if (!isCronAuthorized(authorization, cronSecret)) return answer(401, { status: 'unauthorized' });

  if (store === undefined) {
    await reportError(
      new KeepAliveConfigError('The daily job is on but its Supabase settings are missing'),
    );
    return answer(500, { status: 'error' });
  }

  try {
    await store.keepAlive();
  } catch (error) {
    await reportError(error);
    return isDatabaseUnavailable(error)
      ? answer(503, { status: 'unavailable' })
      : answer(500, { status: 'error' });
  }
  await upkeep();
  return answer(200, { status: 'ok' });
}
