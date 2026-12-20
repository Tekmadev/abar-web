import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const menuImportEnvSchema = serverEnvSchema.pick({
  ABAR_MENU_IMPORT: true,
  ANTHROPIC_API_KEY: true,
  CRON_SECRET: true,
  SUPABASE_SECRET_KEY: true,
  VERCEL: true,
});

export type MenuImportEnv = Pick<
  ServerEnv,
  'ABAR_MENU_IMPORT' | 'ANTHROPIC_API_KEY' | 'CRON_SECRET' | 'SUPABASE_SECRET_KEY' | 'VERCEL'
>;

/** The variables the menu import (lib/menu-import) uses, read on each call so tests can change them. */
export function readMenuImportEnv(): MenuImportEnv {
  return parseEnv(menuImportEnvSchema, process.env, 'menu import');
}

/** What stops the menu import from working as set up; empty when nothing does. */
export function menuImportProblems(server: MenuImportEnv): string[] {
  if (!server.ABAR_MENU_IMPORT || !server.VERCEL) return [];
  const problems: string[] = [];
  if (server.ANTHROPIC_API_KEY === undefined) {
    problems.push('ANTHROPIC_API_KEY is not set: without it no menu can be read.');
  }
  if (server.SUPABASE_SECRET_KEY === undefined) {
    problems.push('SUPABASE_SECRET_KEY is not set: without it no file can be stored or read.');
  }
  if (server.CRON_SECRET === undefined) {
    problems.push(
      'CRON_SECRET is not set: without it the daily job never deletes old files (kept for 30 days).',
    );
  }
  return problems;
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertMenuImportReady(server: MenuImportEnv): void {
  const problems = menuImportProblems(server);
  if (problems.length === 0) return;
  throw new Error(
    [
      'The menu import is switched on (ABAR_MENU_IMPORT) but is not ready:',
      ...problems.map((problem) => `  - ${problem}`),
      'See docs/RUNBOOK.md, "Menu import".',
    ].join('\n'),
  );
}
