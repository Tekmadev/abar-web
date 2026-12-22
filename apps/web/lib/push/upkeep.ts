import 'server-only';

import { reportServerError } from '@/lib/report-server-error';

import { canSendPushes, PushNotReadyError } from './database';
import { readDueReceipts } from './deliver';

/**
 * Notifications' daily upkeep, run by the keep-alive cron job (app/api/cron/keep-alive), in the
 * night between two runs of the reminders: Expo keeps a receipt for a day. Order alerts read them
 * too, but a quiet evening may have none. Never throws.
 */
export async function runPushUpkeep(): Promise<void> {
  if (!canSendPushes()) return;
  try {
    await readDueReceipts();
  } catch (error) {
    if (error instanceof PushNotReadyError) return;
    await reportServerError(error, 'push-upkeep');
  }
}
