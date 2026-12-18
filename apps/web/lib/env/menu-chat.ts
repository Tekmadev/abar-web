import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const menuChatEnvSchema = serverEnvSchema.pick({
  ABAR_MENU_CHAT: true,
  SUPABASE_SECRET_KEY: true,
  VERCEL: true,
});

export type MenuChatEnv = Pick<ServerEnv, 'ABAR_MENU_CHAT' | 'SUPABASE_SECRET_KEY' | 'VERCEL'>;

/**
 * The variables the menu chat (lib/chat) uses, read on each call so tests can change them. The
 * build checks them too (`assertMenuChatReady`).
 */
export function readMenuChatEnv(): MenuChatEnv {
  return parseEnv(menuChatEnvSchema, process.env, 'menu chat');
}

/** What stops the menu chat from working as set up; empty when nothing does. */
export function menuChatProblems(server: MenuChatEnv): string[] {
  if (server.ABAR_MENU_CHAT && server.VERCEL && server.SUPABASE_SECRET_KEY === undefined) {
    return [
      'ABAR_MENU_CHAT is on but SUPABASE_SECRET_KEY is not set: without it every guest counts as one address, the web server, and they share its limit.',
    ];
  }
  return [];
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertMenuChatReady(server: MenuChatEnv): void {
  const problems = menuChatProblems(server);
  if (problems.length === 0) return;
  throw new Error(
    [
      'The menu chat is half set up:',
      ...problems.map((problem) => `  - ${problem}`),
      'See docs/RUNBOOK.md, "Menu chat".',
    ].join('\n'),
  );
}
