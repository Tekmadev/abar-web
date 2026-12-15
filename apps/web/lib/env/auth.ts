import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const authEnvSchema = serverEnvSchema.pick({
  ABAR_GOOGLE_SIGN_IN: true,
  ABAR_AUTH_FORWARD_IP: true,
  SUPABASE_SECRET_KEY: true,
  VERCEL: true,
});

export type AuthEnv = Pick<
  ServerEnv,
  'ABAR_GOOGLE_SIGN_IN' | 'ABAR_AUTH_FORWARD_IP' | 'SUPABASE_SECRET_KEY' | 'VERCEL'
>;

/**
 * The variables diner sign-up (lib/auth) uses, read on each call so tests can change them. The
 * build checks them too (`assertAuthReady`).
 */
export function readAuthEnv(): AuthEnv {
  return parseEnv(authEnvSchema, process.env, 'diner sign-up');
}

/** What stops diner sign-up from working as set up; empty when nothing does. */
export function authProblems(server: AuthEnv): string[] {
  if (server.ABAR_AUTH_FORWARD_IP && server.SUPABASE_SECRET_KEY === undefined) {
    return [
      'ABAR_AUTH_FORWARD_IP is on but SUPABASE_SECRET_KEY is not set: Supabase only takes the diner address with a secret key.',
    ];
  }
  return [];
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertAuthReady(server: AuthEnv): void {
  const problems = authProblems(server);
  if (problems.length === 0) return;
  throw new Error(
    [
      'Diner sign-up is half set up:',
      ...problems.map((problem) => `  - ${problem}`),
      'See docs/RUNBOOK.md, "Diner sign-up on the web".',
    ].join('\n'),
  );
}
