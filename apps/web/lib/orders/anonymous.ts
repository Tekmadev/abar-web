import 'server-only';

import { randomBytes } from 'node:crypto';

import { after } from 'next/server';

import { authCallOptions } from '@/lib/auth/codes';
import { type AuthResult, refreshSession, signInAnonymously } from '@/lib/auth/gotrue';
import { type Session, sessionClaims, sessionNeedsRefresh } from '@/lib/auth/session';
import { createMergeTicket, redeemMergeTicket } from '@/lib/auth/user-api';
import type { AuthEnv } from '@/lib/env/auth';
import { hashIpKey, ipRateKey } from '@/lib/leads/ip';
import { createWindowLimiter, type WindowLimiter, type WindowLimits } from '@/lib/rate-limit';
import { reportServerError } from '@/lib/report-server-error';

const MINUTE = 60_000;

/**
 * A diner can order without an account: their first order starts an anonymous session
 * (Supabase's anonymous sign-in). Supabase limits those per address, but the web asks from its
 * server, so without IP forwarding it sees one address for every diner. This limit counts each
 * diner's address on this server instance (lib/rate-limit.ts), as for texted codes. A busy
 * restaurant's Wi-Fi is one address for all its diners, hence 60 an hour.
 */
export const ANONYMOUS_SESSION_LIMITS = {
  perKey: { max: 60, windowMs: 60 * MINUTE },
  instance: [{ max: 1000, windowMs: 60 * MINUTE }],
} as const satisfies WindowLimits;

export function createAnonymousLimiter(): WindowLimiter {
  return createWindowLimiter(ANONYMOUS_SESSION_LIMITS);
}

const memoryKey = randomBytes(32).toString('hex');

export interface AnonymousRequestContext {
  env: AuthEnv;
  /** The diner's address when the platform gives a trustworthy one (`x-real-ip` on Vercel). */
  ip: string | undefined;
  limiter: WindowLimiter;
  now: number;
}

/** A new anonymous session for a diner who orders before signing in. */
export async function startAnonymousSession(
  context: AnonymousRequestContext,
): Promise<AuthResult<Session>> {
  const key = ipRateKey(context.ip);
  if (
    !context.limiter.take(key === undefined ? undefined : hashIpKey(key, memoryKey), context.now)
  ) {
    return { ok: false, error: 'too_many_attempts' };
  }
  return signInAnonymously(authCallOptions(context));
}

/**
 * After a diner who ordered anonymously signs in (a texted code or Google), their orders move to
 * the account they signed in to, with a merge ticket made as the anonymous session and redeemed
 * as the new one (docs/DATA_MODEL.md, "Merging an anonymous session into an existing account").
 * Does nothing for a session that was not anonymous. Never throws: signing in has worked either
 * way, and a failure is reported.
 */
export async function mergeAnonymousOrders(
  from: Session | null,
  into: Session,
  area: string,
): Promise<'merged' | 'skipped' | 'failed'> {
  const claims = from === null ? null : sessionClaims(from);
  if (from === null || !claims?.isAnonymous) return 'skipped';
  if (sessionClaims(into)?.userId === claims.userId) return 'skipped';
  try {
    let source = from;
    if (sessionNeedsRefresh(from, Date.now())) {
      const refreshed = await refreshSession(from.refreshToken);
      // An anonymous session that can no longer be refreshed has nothing left to hand over.
      if (!refreshed.ok) return refreshed.error === 'session_expired' ? 'skipped' : 'failed';
      source = refreshed.value;
    }
    const token = await createMergeTicket(source.accessToken);
    await redeemMergeTicket(into.accessToken, token);
    return 'merged';
  } catch (error) {
    after(() => reportServerError(error, area));
    return 'failed';
  }
}
