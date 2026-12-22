import 'server-only';

import { randomUUID } from 'node:crypto';

import type { AuthEnv } from '@/lib/env/auth';

/**
 * The check against robots before a code is texted (Cloudflare Turnstile): every text costs money,
 * and a script that asks for thousands can run up a bill or bother strangers. The page gets a
 * token from Cloudflare (components/auth/turnstile.ts) and this asks Cloudflare what it is worth.
 * Only the answer to this question counts: a page can claim anything.
 *
 * Off until TURNSTILE_SECRET_KEY is set (docs/RUNBOOK.md, "Check against robots").
 */

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** How long a person waits for Cloudflare's answer, per try. */
const VERIFY_TIMEOUT_MS = 5_000;

/** Cloudflare's longest token. */
export const MAX_ROBOT_TOKEN_LENGTH = 2048;

/** Cloudflare's reasons that say something about the token. Any other is our fault, or theirs. */
const TOKEN_REASONS = new Set([
  'missing-input-response',
  'invalid-input-response',
  'timeout-or-duplicate',
]);

export type RobotCheckEnv = Pick<AuthEnv, 'TURNSTILE_SECRET_KEY' | 'ABAR_TURNSTILE_VERIFY_URL'>;

interface Verdict {
  success?: unknown;
  'error-codes'?: unknown;
}

async function ask(url: string, body: string): Promise<Verdict> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  });
  if (response.status >= 500) throw new Error(`answered ${String(response.status)}`);
  return (await response.json()) as Verdict;
}

/**
 * Whether a person is behind the request, going by the token its page got. True while the check is
 * off. Throws when Cloudflare cannot say, and then no code is texted: an outage must not open the
 * door it guards.
 */
export async function isPerson(
  token: string | undefined,
  { env, ip }: { env: RobotCheckEnv; ip: string | undefined },
): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (secret === undefined) return true;
  if (token === undefined || token === '' || token.length > MAX_ROBOT_TOKEN_LENGTH) return false;

  // A token counts once. The key lets the second try ask about it again, not spend it again.
  const body = JSON.stringify({
    secret,
    response: token,
    remoteip: ip,
    idempotency_key: randomUUID(),
  });
  const url = env.ABAR_TURNSTILE_VERIFY_URL ?? VERIFY_URL;
  let verdict: Verdict;
  try {
    verdict = await ask(url, body).catch(() => ask(url, body));
  } catch (error) {
    throw new Error('The check against robots could not be asked.', { cause: error });
  }
  if (verdict.success === true) return true;
  const reasons = Array.isArray(verdict['error-codes'])
    ? verdict['error-codes'].filter((reason) => typeof reason === 'string')
    : [];
  if (reasons.length > 0 && reasons.every((reason) => TOKEN_REASONS.has(reason))) return false;
  throw new Error(`The check against robots does not work: ${reasons.join(', ') || 'no reason'}`);
}
