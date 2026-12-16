'use server';

import { PlaceOrderInput, type PlaceOrderIssue } from '@tekmadev/abar-shared/schemas';
import { headers } from 'next/headers';
import { after } from 'next/server';

import { clearSession, currentSession, writeSession } from '@/lib/auth/server';
import type { Session } from '@/lib/auth/session';
import { placeOrder, UserApiError } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { reportServerError } from '@/lib/report-server-error';

import {
  type AnonymousRequestContext,
  createAnonymousLimiter,
  startAnonymousSession,
} from './anonymous';

const AREA = 'orders';

export type PlaceOrderActionResult =
  | { ok: true; orderId: string }
  /** What the diner can fix, as the database found it (`line` -1 is the whole order). */
  | { ok: false; issues: PlaceOrderIssue[] }
  | { ok: false; error: 'invalid' | 'too_many_attempts' | 'unavailable' };

const limiter = createAnonymousLimiter();

async function requestContext(): Promise<AnonymousRequestContext> {
  const env = readAuthEnv();
  const ip = env.VERCEL ? ((await headers()).get('x-real-ip') ?? undefined) : undefined;
  return { env, ip, limiter, now: Date.now() };
}

/** A new anonymous session, saved in the cookie; or why there is none. */
async function startSession(): Promise<
  { ok: true; session: Session } | { ok: false; error: 'too_many_attempts' | 'unavailable' }
> {
  const started = await startAnonymousSession(await requestContext());
  if (!started.ok) {
    if (started.error !== 'too_many_attempts') {
      after(() => reportServerError(new Error(`Anonymous sign-in: ${started.error}`), AREA));
    }
    return {
      ok: false,
      error: started.error === 'too_many_attempts' ? started.error : 'unavailable',
    };
  }
  await writeSession(started.value);
  return { ok: true, session: started.value };
}

/**
 * A6: places the diner's order. The database prices every line from the published menu and
 * checks the restaurant, the table and the limits (`place_order`). A diner who is not signed in
 * orders with a new anonymous session; signing in later takes the order along
 * (lib/orders/anonymous.ts). Never throws.
 */
export async function placeOrderAction(input: unknown): Promise<PlaceOrderActionResult> {
  const parsed = PlaceOrderInput.safeParse(input);
  if (!parsed.success || parsed.data.channel !== 'web') return { ok: false, error: 'invalid' };
  try {
    let session = await currentSession();
    if (session === null) {
      const started = await startSession();
      if (!started.ok) return started;
      session = started.session;
    }
    let result;
    try {
      result = await placeOrder(session.accessToken, parsed.data);
    } catch (error) {
      if (!(error instanceof UserApiError && error.failure === 'signed_out')) throw error;
      // The session was refused (its account is gone): order with a new anonymous one.
      await clearSession();
      const started = await startSession();
      if (!started.ok) return started;
      result = await placeOrder(started.session.accessToken, parsed.data);
    }
    return result.ok
      ? { ok: true, orderId: result.order.id }
      : { ok: false, issues: result.issues };
  } catch (error) {
    after(() => reportServerError(error, AREA));
    // `refused`: the database found the order malformed, which the shared schema should catch.
    return {
      ok: false,
      error:
        error instanceof UserApiError && error.failure === 'refused' ? 'invalid' : 'unavailable',
    };
  }
}
