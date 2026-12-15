import type { ServerEnv } from '@/lib/env/schema';
import { readTeamAccessEnv } from '@/lib/env/team-access';

import { type TeamAccessConfig, verifyTeamAccess } from './token';

/** The code and the secret when team access is set up, otherwise `undefined` (off). */
export function teamAccessConfig(
  env: Pick<ServerEnv, 'ABAR_TEAM_ACCESS_CODE' | 'ABAR_TEAM_ACCESS_SECRET'>,
): TeamAccessConfig | undefined {
  const code = env.ABAR_TEAM_ACCESS_CODE;
  const secret = env.ABAR_TEAM_ACCESS_SECRET;
  if (code === undefined || secret === undefined) return undefined;
  return { code, secret };
}

/**
 * Whether this browser has team access right now (its cookie, `value`), or `off` when team access
 * is not set up on this server. For the /access page; proxy.ts checks the cookie itself.
 */
export function teamAccessStatus(
  value: string | undefined,
  env: Pick<ServerEnv, 'ABAR_TEAM_ACCESS_CODE' | 'ABAR_TEAM_ACCESS_SECRET'> = readTeamAccessEnv(),
  now: number = Date.now(),
): 'off' | 'granted' | 'none' {
  const config = teamAccessConfig(env);
  if (config === undefined) return 'off';
  return verifyTeamAccess(value, config, now) === undefined ? 'none' : 'granted';
}
