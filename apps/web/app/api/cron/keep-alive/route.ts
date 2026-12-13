import { connection } from 'next/server';

import { keepAliveConfig } from '@/lib/leads/config';
import { keepAlive } from '@/lib/leads/keep-alive';
import { createSupabaseLeadStore } from '@/lib/leads/store';
import { reportServerError } from '@/lib/report-server-error';

/**
 * Daily keep-alive for the lead form's free Supabase project, called by the Vercel cron job in
 * apps/web/vercel.json (path `KEEP_ALIVE_PATH` in lib/routing/prelaunch.ts). Vercel calls it
 * with GET on the production deployment and sends `Authorization: Bearer <CRON_SECRET>`.
 * What it answers in each case is in lib/leads/keep-alive.ts.
 */
export async function GET(request: Request): Promise<Response> {
  // Never prerendered or cached: every call must reach the database.
  await connection();
  const config = keepAliveConfig();
  return keepAlive(request.headers.get('authorization'), {
    enabled: config.enabled,
    cronSecret: config.cronSecret,
    store:
      config.store === undefined
        ? undefined
        : createSupabaseLeadStore({
            url: config.store.supabaseUrl,
            secretKey: config.store.secretKey,
          }),
    reportError: (error) => reportServerError(error, 'lead-keep-alive'),
  });
}
