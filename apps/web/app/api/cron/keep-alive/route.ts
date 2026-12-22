import { connection } from 'next/server';

import { runChatUpkeep } from '@/lib/chat/upkeep';
import { keepAliveConfig } from '@/lib/leads/config';
import { keepAlive } from '@/lib/leads/keep-alive';
import { createSupabaseLeadStore } from '@/lib/leads/store';
import { importStore } from '@/lib/menu-import/store';
import { deleteOldFiles } from '@/lib/menu-import/upkeep';
import { runPushUpkeep } from '@/lib/push/upkeep';
import { reportServerError } from '@/lib/report-server-error';

/**
 * Daily keep-alive for the free Supabase project, and the upkeep of the menu chat, of menu imports
 * and of notifications, called by a Vercel cron job in apps/web/vercel.json (path `KEEP_ALIVE_PATH`
 * in lib/routing/prelaunch.ts). Vercel calls it with GET on the production deployment and sends
 * `Authorization: Bearer <CRON_SECRET>`.
 * What it answers in each case is in lib/leads/keep-alive.ts.
 */
export async function GET(request: Request): Promise<Response> {
  // Never prerendered or cached: every call must reach the database.
  await connection();
  const config = keepAliveConfig();
  const { store } = config;
  return keepAlive(request.headers.get('authorization'), {
    enabled: config.enabled,
    cronSecret: config.cronSecret,
    store:
      store === undefined
        ? undefined
        : createSupabaseLeadStore({ url: store.supabaseUrl, secretKey: store.secretKey }),
    upkeep: async () => {
      if (store === undefined) return;
      await runChatUpkeep({
        ...store,
        chatOn: config.chatOn,
        reportError: (error) => reportServerError(error, 'menu-chat-upkeep'),
      });
      await deleteOldFiles({
        store: importStore(store),
        importOn: config.importOn,
        reportError: (error) => reportServerError(error, 'menu-import-upkeep'),
      });
      await runPushUpkeep();
    },
    reportError: (error) => reportServerError(error, 'lead-keep-alive'),
  });
}
