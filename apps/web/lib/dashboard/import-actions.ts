'use server';

import { MenuImportFiles, Uuid } from '@tekmadev/abar-shared/schemas';
import { after } from 'next/server';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';
import { menuImportConfig, readImportHere } from '@/lib/menu-import/config';
import { reportServerError } from '@/lib/report-server-error';

import { getMenuImport, retryMenuImport, startMenuImport } from './import-api';
import type { FollowImportResult, RetryImportResult, StartImportResult } from './import-flow';

/**
 * The server actions of the page that brings in a menu. Each is a public POST endpoint: every input
 * is checked here, Postgres decides whose import it is, and none throws to the browser.
 */

const run = <T>(call: (accessToken: string) => Promise<T>) =>
  answerAs(currentSession, 'menu-import', call);

/**
 * Starts an import: one address for each file, which the browser sends the file to. The page makes
 * `importId` and keeps it for retries. Nothing is read until `followMenuImportAction`.
 */
export async function startMenuImportAction(
  restaurantId: unknown,
  importId: unknown,
  files: unknown,
): Promise<StartImportResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const id = Uuid.safeParse(importId);
  const chosen = MenuImportFiles.safeParse(files);
  if (!restaurant.success || !id.success || !chosen.success) return { ok: false, error: 'invalid' };
  const config = menuImportConfig();
  if (config === undefined) return { ok: false, error: 'unavailable' };
  return run<StartImportResult>(async (accessToken) => {
    const started = await startMenuImport(accessToken, {
      restaurantId: restaurant.data,
      importId: id.data,
      files: chosen.data,
    });
    if (!started.ok) return started;
    // An id that was used before, for other files.
    if (started.files.length !== chosen.data.length) return { ok: false, error: 'invalid' };
    try {
      const uploads = await Promise.all(started.files.map((path) => config.store.uploadUrl(path)));
      return { ok: true, uploads };
    } catch (error) {
      after(() => reportServerError(error, 'menu-import'));
      return { ok: false, error: 'unavailable' };
    }
  });
}

/**
 * How an import is doing. While nobody reads it, this server starts to, after it has answered: only
 * one can at a time (`lease_menu_import`), so asking often costs nothing.
 */
export async function followMenuImportAction(importId: unknown): Promise<FollowImportResult> {
  const id = Uuid.safeParse(importId);
  if (!id.success) return { ok: false, error: 'not_found' };
  return run<FollowImportResult>(async (accessToken) => {
    const progress = await getMenuImport(accessToken, id.data);
    if (progress === null) return { ok: false, error: 'not_found' };
    if (progress.waiting) after(() => readImportHere(progress.id));
    return { ok: true, progress };
  });
}

/** "Try again": the same files once more, from the next time the page asks how it goes. */
export async function retryMenuImportAction(importId: unknown): Promise<RetryImportResult> {
  const id = Uuid.safeParse(importId);
  if (!id.success) return { ok: false, error: 'not_found' };
  return run<RetryImportResult>(async (accessToken) => {
    const result = await retryMenuImport(accessToken, id.data);
    return result.ok ? { ok: true } : { ok: false, error: 'not_found' };
  });
}
