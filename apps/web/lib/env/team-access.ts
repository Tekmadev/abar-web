import { parseEnv, type ServerEnv, serverEnvSchema } from './schema';

const teamAccessEnvSchema = serverEnvSchema.pick({
  ABAR_TEAM_ACCESS_CODE: true,
  ABAR_TEAM_ACCESS_SECRET: true,
  ABAR_TEAM_RESTAURANT_SLUG: true,
  ABAR_TEAM_TABLE_CODE: true,
  VERCEL: true,
});

export type TeamAccessEnv = Pick<
  ServerEnv,
  | 'ABAR_TEAM_ACCESS_CODE'
  | 'ABAR_TEAM_ACCESS_SECRET'
  | 'ABAR_TEAM_RESTAURANT_SLUG'
  | 'ABAR_TEAM_TABLE_CODE'
  | 'VERCEL'
>;

/**
 * The variables team access (lib/access) uses, read on each call so the /access page and its
 * action follow the running server (and tests can change them). The build checks them too
 * (`assertTeamAccessReady`, below).
 */
export function readTeamAccessEnv(): TeamAccessEnv {
  return parseEnv(teamAccessEnvSchema, process.env, 'team access');
}

export interface TeamAccessCheckInput {
  server: Pick<ServerEnv, 'ABAR_TEAM_ACCESS_CODE' | 'ABAR_TEAM_ACCESS_SECRET'>;
}

/**
 * What stops team access (lib/access) from working as set up. Both variables or neither: one
 * alone would leave /access saying it is off, which is easy to miss after a deploy. Empty when
 * both are unset (team access off) or both are fine.
 */
export function teamAccessProblems({ server }: TeamAccessCheckInput): string[] {
  const code = server.ABAR_TEAM_ACCESS_CODE;
  const secret = server.ABAR_TEAM_ACCESS_SECRET;
  if (code === undefined && secret === undefined) return [];
  if (code === undefined) {
    return ['ABAR_TEAM_ACCESS_CODE is not set. It is the password the team types at /access.'];
  }
  if (secret === undefined) {
    return [
      'ABAR_TEAM_ACCESS_SECRET is not set. Use at least 16 random characters, different from the code (nobody types it).',
    ];
  }
  if (code === secret.trim()) {
    return ['ABAR_TEAM_ACCESS_SECRET must differ from ABAR_TEAM_ACCESS_CODE.'];
  }
  return [];
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertTeamAccessReady(input: TeamAccessCheckInput): void {
  const problems = teamAccessProblems(input);
  if (problems.length === 0) return;
  throw new Error(
    [
      'Team access (/access) is half set up:',
      ...problems.map((problem) => `  - ${problem}`),
      'Set both variables, or neither: see docs/RUNBOOK.md, "Team access before launch".',
    ].join('\n'),
  );
}
