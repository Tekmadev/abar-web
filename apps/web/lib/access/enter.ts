import 'server-only';

import { hashIpKey, ipRateKey } from '@/lib/leads/ip';
import type { WindowLimiter, WindowLimits } from '@/lib/rate-limit';

import { TEAM_ACCESS_CODE_MAX, TEAM_ACCESS_FIELD, type TeamAccessFormState } from './state';
import { newTeamAccess, teamAccessCodeMatches, type TeamAccessConfig } from './token';

const MINUTE = 60_000;

/**
 * Tries at /access, right or wrong, per IP and per server instance (lib/rate-limit.ts). A long
 * random code is the real protection; these slow down guessing a weaker one. The instance limit
 * also holds when the IP is unknown, and is kept well above what the team needs, since anyone
 * reaching it blocks the team on that instance for up to an hour. Past either limit, the code is
 * not checked at all.
 */
export const TEAM_ACCESS_LIMITS: WindowLimits = {
  perKey: { max: 5, windowMs: 15 * MINUTE },
  instance: [{ max: 60, windowMs: 60 * MINUTE }],
};

export interface EnterTeamAccessDeps {
  /** `undefined` when team access is off (lib/access/config.ts). */
  config: TeamAccessConfig | undefined;
  /** The visitor's IP address when the platform provides a trustworthy one. */
  ip: string | undefined;
  limiter: WindowLimiter;
  /** The server's clock, in milliseconds. */
  now: number;
}

export type TeamAccessResult =
  | { status: 'granted'; cookie: string }
  | (TeamAccessFormState & { status: Exclude<TeamAccessFormState['status'], 'idle'> });

/**
 * What the team access form's server action does, without the request and the cookie store so
 * it can be tested. A server action is a public POST endpoint: every check happens here.
 * The address goes into the limiter only as an HMAC with the secret, and only in memory.
 */
export function enterTeamAccess(formData: FormData, deps: EnterTeamAccessDeps): TeamAccessResult {
  const { config } = deps;
  if (config === undefined) return { status: 'off' };

  const value = formData.get(TEAM_ACCESS_FIELD);
  const code = typeof value === 'string' ? value.slice(0, TEAM_ACCESS_CODE_MAX) : '';
  if (code.trim() === '') return { status: 'empty' };

  const key = ipRateKey(deps.ip);
  const ipHmac = key === undefined ? undefined : hashIpKey(key, config.secret);
  if (!deps.limiter.take(ipHmac, deps.now)) return { status: 'rate_limited' };

  if (!teamAccessCodeMatches(code, config)) return { status: 'wrong' };
  return { status: 'granted', cookie: newTeamAccess(config, deps.now) };
}
