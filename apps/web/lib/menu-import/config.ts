import 'server-only';

import { readMenuImportEnv } from '@/lib/env/menu-import';
import { publicEnv } from '@/lib/env/public';
import { reportServerError } from '@/lib/report-server-error';

import { claudeWith } from './claude';
import { readImport } from './read';
import { type ImportStore, importStore } from './store';

/** How long a server reads before the next goes on: `maxDuration` is 300 (the menu's pages). */
const READING_MS = 270_000;

/** Secrets: never send any of this to the browser. */
interface MenuImportConfig {
  store: ImportStore;
  apiKey: string;
}

/** Undefined while the import is switched off or lacks a setting: then no page offers it. */
export function menuImportConfig(): MenuImportConfig | undefined {
  const env = readMenuImportEnv();
  const supabaseUrl = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  if (
    !env.ABAR_MENU_IMPORT ||
    env.ANTHROPIC_API_KEY === undefined ||
    env.SUPABASE_SECRET_KEY === undefined ||
    supabaseUrl === undefined
  ) {
    return undefined;
  }
  return {
    store: importStore({ supabaseUrl, secretKey: env.SUPABASE_SECRET_KEY }),
    apiKey: env.ANTHROPIC_API_KEY,
  };
}

/** Reads an import on this server, for as long as it may. Never throws. */
export async function readImportHere(importId: string): Promise<void> {
  const config = menuImportConfig();
  if (config === undefined) return;
  await readImport(importId, {
    store: config.store,
    ask: claudeWith(config.apiKey),
    reportError: (error) => reportServerError(error, 'menu-import'),
    timeLimitMs: READING_MS,
  });
}
