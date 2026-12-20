import 'server-only';

import { type ImportStore, ImportStoreError } from './store';

/**
 * Deletes the files of imports over 30 days old, once a day (app/api/cron/keep-alive). First in
 * storage, then the database hears of it, so a day that goes wrong is made good on the next.
 * Never throws: what goes wrong is reported.
 */
export async function deleteOldFiles({
  store,
  importOn,
  reportError,
}: {
  store: Pick<ImportStore, 'oldFiles' | 'deleteFiles' | 'forgetFiles'>;
  /** ABAR_MENU_IMPORT: while it is off, the database may not have the function yet. */
  importOn: boolean;
  reportError: (error: unknown) => Promise<void>;
}): Promise<void> {
  try {
    const old = await store.oldFiles();
    if (old.length === 0) return;
    await store.deleteFiles(old.flatMap(({ files }) => files));
    await store.forgetFiles(old.map(({ import_id }) => import_id));
  } catch (error) {
    if (!importOn && error instanceof ImportStoreError && error.status === 404) return;
    await reportError(error);
  }
}
