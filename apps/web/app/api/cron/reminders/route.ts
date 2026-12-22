import { connection } from 'next/server';

import { isCronAuthorized } from '@/lib/cron/authorized';
import { serverEnv } from '@/lib/env/server';
import { canSendPushes } from '@/lib/push/database';
import { sendRewardReminders } from '@/lib/push/reward-reminders';

/**
 * Reminds guests of their rewards, once a day, called by a Vercel cron job in apps/web/vercel.json
 * (path `REMINDERS_PATH` in lib/routing/prelaunch.ts), as the keep-alive job is. It runs between
 * 17:00 and 18:00 UTC: daytime in every Canadian time zone, summer and winter. The database checks
 * the restaurant's own clock again.
 *
 * - No CRON_SECRET or no database settings (previews, development): 404.
 * - No `Authorization: Bearer <CRON_SECRET>`, or a wrong one: 401, before any database call.
 * - Sent, or nothing to send: 200. The migration is not approved yet: 200, `not_ready`.
 * - Something went wrong: 500, reported. Vercel does not try again; what was not sent is the next
 *   day's.
 *
 * The answer never says how many guests were told.
 */
export async function GET(request: Request): Promise<Response> {
  // Never prerendered or cached: every call must reach the database.
  await connection();
  const { CRON_SECRET: secret } = serverEnv;
  if (secret === undefined || !canSendPushes()) return answer(404, 'not_found');
  if (!isCronAuthorized(request.headers.get('authorization'), secret)) {
    return answer(401, 'unauthorized');
  }
  const status = await sendRewardReminders();
  return answer(status === 'failed' ? 500 : 200, status);
}

function answer(status: number, what: string): Response {
  return Response.json({ status: what }, { status, headers: { 'Cache-Control': 'no-store' } });
}
