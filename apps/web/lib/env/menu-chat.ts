import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const menuChatEnvSchema = serverEnvSchema.pick({
  ABAR_MENU_CHAT: true,
  CRON_SECRET: true,
  SUPABASE_SECRET_KEY: true,
  VERCEL: true,
});

export type MenuChatEnv = Pick<
  ServerEnv,
  'ABAR_MENU_CHAT' | 'CRON_SECRET' | 'SUPABASE_SECRET_KEY' | 'VERCEL'
>;

/**
 * The variables the menu chat (lib/chat) uses, read on each call so tests can change them. The
 * build checks them too (`assertMenuChatReady`).
 */
export function readMenuChatEnv(): MenuChatEnv {
  return parseEnv(menuChatEnvSchema, process.env, 'menu chat');
}

/** What stops the menu chat from working as set up; empty when nothing does. */
export function menuChatProblems(server: MenuChatEnv): string[] {
  if (!server.ABAR_MENU_CHAT || !server.VERCEL) return [];
  const problems: string[] = [];
  if (server.SUPABASE_SECRET_KEY === undefined) {
    problems.push(
      'SUPABASE_SECRET_KEY is not set: without it every guest counts as one address, the web server, and they share its limit.',
    );
  }
  if (server.CRON_SECRET === undefined) {
    problems.push(
      'CRON_SECRET is not set: without it the daily job never deletes old conversations (kept for 90 days).',
    );
  }
  return problems;
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertMenuChatReady(server: MenuChatEnv): void {
  const problems = menuChatProblems(server);
  if (problems.length === 0) return;
  throw new Error(
    [
      'The menu chat is switched on (ABAR_MENU_CHAT) but is not ready:',
      ...problems.map((problem) => `  - ${problem}`),
      'See docs/RUNBOOK.md, "Menu chat".',
    ].join('\n'),
  );
}
