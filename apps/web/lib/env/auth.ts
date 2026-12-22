import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const authEnvSchema = serverEnvSchema.pick({
  ABAR_GOOGLE_SIGN_IN: true,
  ABAR_AUTH_FORWARD_IP: true,
  SUPABASE_SECRET_KEY: true,
  TURNSTILE_SECRET_KEY: true,
  ABAR_TURNSTILE_VERIFY_URL: true,
  VERCEL: true,
});

export type AuthEnv = Pick<
  ServerEnv,
  | 'ABAR_GOOGLE_SIGN_IN'
  | 'ABAR_AUTH_FORWARD_IP'
  | 'SUPABASE_SECRET_KEY'
  | 'TURNSTILE_SECRET_KEY'
  | 'ABAR_TURNSTILE_VERIFY_URL'
  | 'VERCEL'
>;

/**
 * The variables diner sign-up (lib/auth) uses, read on each call so tests can change them. The
 * build checks them too (`assertAuthReady`).
 */
export function readAuthEnv(): AuthEnv {
  return parseEnv(authEnvSchema, process.env, 'diner sign-up');
}

/** What stops diner sign-up from working as set up; empty when nothing does. */
export function authProblems(server: AuthEnv, turnstileSiteKey?: string): string[] {
  const problems: string[] = [];
  const noSecretKey = server.SUPABASE_SECRET_KEY === undefined;
  if (server.ABAR_AUTH_FORWARD_IP && noSecretKey) {
    problems.push(
      'ABAR_AUTH_FORWARD_IP is on but SUPABASE_SECRET_KEY is not set: Supabase only takes the diner address with a secret key.',
    );
  }
  const checksForRobots = server.TURNSTILE_SECRET_KEY !== undefined;
  if (checksForRobots !== (turnstileSiteKey !== undefined)) {
    problems.push(
      'NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY go together: with only one, nobody could be texted a code, or nothing would be checked.',
    );
  }
  if (checksForRobots && noSecretKey) {
    problems.push(
      'TURNSTILE_SECRET_KEY is set but SUPABASE_SECRET_KEY is not: Supabase, once it checks for robots too, would refuse the site.',
    );
  }
  return problems;
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertAuthReady(server: AuthEnv, turnstileSiteKey?: string): void {
  const problems = authProblems(server, turnstileSiteKey);
  if (problems.length === 0) return;
  throw new Error(
    [
      'Diner sign-up is half set up:',
      ...problems.map((problem) => `  - ${problem}`),
      'See docs/RUNBOOK.md, "Diner sign-up on the web" and "Check against robots".',
    ].join('\n'),
  );
}
