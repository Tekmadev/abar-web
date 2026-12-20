import 'server-only';

import {
  type MenuImportFile,
  MenuImportProgress,
  RetryMenuImportResult,
  StartMenuImportResult,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { parse, request } from '@/lib/auth/user-api';

import type { RecentImport } from './import-flow';

/**
 * Menu imports as the owner or manager signed in (docs/DATA_MODEL.md, "Importing a menu"). Postgres
 * checks that they run the restaurant. Failures throw a `UserApiError` (lib/auth/user-api.ts).
 */

const call = (name: string, accessToken: string, body: Record<string, unknown>) =>
  request(`rpc/${name}`, accessToken, { method: 'POST', body });

/** Where the files of a new import go. Asking again with the same id gives the same answer. */
export async function startMenuImport(
  accessToken: string,
  input: { restaurantId: string; importId: string; files: readonly MenuImportFile[] },
) {
  const answer = await call('start_menu_import', accessToken, {
    p_restaurant_id: input.restaurantId,
    p_import_id: input.importId,
    p_files: input.files,
  });
  return parse(StartMenuImportResult, answer, 'start_menu_import');
}

/** How an import is doing, or null when there is none or it is not the caller's. */
export async function getMenuImport(accessToken: string, importId: string) {
  const answer = await call('get_menu_import', accessToken, { p_import_id: importId });
  return parse(MenuImportProgress.nullable(), answer, 'get_menu_import');
}

export async function retryMenuImport(accessToken: string, importId: string) {
  const answer = await call('retry_menu_import', accessToken, { p_import_id: importId });
  return parse(RetryMenuImportResult, answer, 'retry_menu_import');
}

const RECENT_MS = 24 * 60 * 60 * 1000;
const RecentRows = z
  .array(z.object({ id: Uuid, status: z.string() }))
  .max(1)
  .transform((rows) => rows[0]);

/**
 * The restaurant's last import of the past day, while it is being read or when it failed. One whose
 * files were never all sent stays `queued`, and is nothing to wait for.
 */
export async function getRecentImport(
  accessToken: string,
  restaurantId: string,
  now = Date.now(),
): Promise<RecentImport | null> {
  const since = encodeURIComponent(new Date(now - RECENT_MS).toISOString());
  const rows = await request(
    `menu_imports?restaurant_id=eq.${encodeURIComponent(restaurantId)}&status=neq.queued&created_at=gte.${since}&select=id,status&order=created_at.desc&limit=1`,
    accessToken,
    { method: 'GET' },
  );
  const last = parse(RecentRows, rows, 'menu_imports');
  if (last?.status === 'processing') return { id: last.id, status: 'reading' };
  return last?.status === 'failed' ? { id: last.id, status: 'failed' } : null;
}
