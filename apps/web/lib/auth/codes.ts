import 'server-only';

import { createHmac, randomBytes } from 'node:crypto';

import type { AuthEnv } from '@/lib/env/auth';
import { hashIpKey, ipRateKey } from '@/lib/leads/ip';
import { createWindowLimiter, type WindowLimiter, type WindowLimits } from '@/lib/rate-limit';

import {
  type AuthCallOptions,
  type AuthResult,
  requestPhoneChange,
  sendPhoneCode,
  verifyPhoneCode,
} from './gotrue';
import { isPerson } from './robot-check';
import type { Session } from './session';

const MINUTE = 60_000;

/**
 * Asking for texted codes and checking them, with the web's own limits in front of Supabase's.
 * Supabase limits codes per number (one a minute) and, per IP address, sign-ins and checks; but
 * the web asks from its server, so without IP forwarding (below) Supabase sees one address for
 * every diner. These limits count each diner's address and number on this server instance
 * (lib/rate-limit.ts): a real but partial limit, as for the lead form.
 *
 * Texts cost money and can be abused to message strangers, so sending is limited more tightly
 * than checking. Addresses and numbers are counted only as HMACs with a key that lives in this
 * process's memory.
 */
export const SEND_CODE_LIMITS = {
  perIp: {
    perKey: { max: 5, windowMs: 15 * MINUTE },
    instance: [{ max: 300, windowMs: 60 * MINUTE }],
  },
  perPhone: { perKey: { max: 3, windowMs: 15 * MINUTE }, instance: [] },
} as const satisfies Record<string, WindowLimits>;

export const CHECK_CODE_LIMITS = {
  perIp: { perKey: { max: 15, windowMs: 15 * MINUTE }, instance: [] },
  perPhone: { perKey: { max: 6, windowMs: 15 * MINUTE }, instance: [] },
} as const satisfies Record<string, WindowLimits>;

export interface CodeLimiters {
  sendIp: WindowLimiter;
  sendPhone: WindowLimiter;
  checkIp: WindowLimiter;
  checkPhone: WindowLimiter;
}

export function createCodeLimiters(): CodeLimiters {
  return {
    sendIp: createWindowLimiter(SEND_CODE_LIMITS.perIp),
    sendPhone: createWindowLimiter(SEND_CODE_LIMITS.perPhone),
    checkIp: createWindowLimiter(CHECK_CODE_LIMITS.perIp),
    checkPhone: createWindowLimiter(CHECK_CODE_LIMITS.perPhone),
  };
}

const memoryKey = randomBytes(32).toString('hex');

function phoneKey(phone: string): string {
  return createHmac('sha256', memoryKey).update(`phone:${phone}`).digest('hex');
}

export interface CodeRequestContext {
  env: AuthEnv;
  /** The diner's address when the platform gives a trustworthy one (`x-real-ip` on Vercel). */
  ip: string | undefined;
  limiters: CodeLimiters;
  now: number;
}

/** Both limits: a phone number and an address each have their own. */
function take(
  ipLimiter: WindowLimiter,
  phoneLimiter: WindowLimiter,
  phone: string,
  context: CodeRequestContext,
) {
  const key = ipRateKey(context.ip);
  const ipKey = key === undefined ? undefined : hashIpKey(key, memoryKey);
  return ipLimiter.take(ipKey, context.now) && phoneLimiter.take(phoneKey(phone), context.now);
}

/**
 * With IP forwarding on (ABAR_AUTH_FORWARD_IP), Supabase counts the diner's own address: the call
 * carries it in `Sb-Forwarded-For` and uses the secret key, which Supabase requires for that.
 *
 * With the check against robots on, the call uses the secret key too: it tells Supabase, which
 * may have the same check switched on for everybody who calls it directly, that this is the site.
 */
export function authCallOptions(context: Pick<CodeRequestContext, 'env' | 'ip'>): AuthCallOptions {
  const { env, ip } = context;
  const apiKey = env.SUPABASE_SECRET_KEY;
  if (apiKey === undefined) return {};
  if (env.ABAR_AUTH_FORWARD_IP && ip !== undefined) return { apiKey, forwardedFor: ip };
  return env.TURNSTILE_SECRET_KEY === undefined ? {} : { apiKey };
}

/**
 * Texts a code to `phone`. With a session that has no phone yet (Google), the code adds the
 * number to that account; otherwise it signs in, or up, with the number. `robotToken` is what the
 * page got from the check against robots; a request that does not pass it is not counted, so
 * robots cannot use up the limits people share.
 */
export async function sendCode(
  phone: string,
  addToAccount: Session | null,
  context: CodeRequestContext,
  robotToken?: string,
): Promise<AuthResult<null>> {
  if (!(await isPerson(robotToken, context))) return { ok: false, error: 'robot_check' };
  const { limiters } = context;
  if (!take(limiters.sendIp, limiters.sendPhone, phone, context)) {
    return { ok: false, error: 'too_many_attempts' };
  }
  const options = authCallOptions(context);
  return addToAccount === null
    ? sendPhoneCode(phone, options)
    : requestPhoneChange(addToAccount.accessToken, phone, options);
}

/**
 * Texts a sign-in code to `phone` without counting it again: for a request `sendCode` already
 * counted that texted nothing, when adding the number to a Google account found it has an account
 * of its own (lib/auth/link.ts).
 */
export async function sendSignInCode(
  phone: string,
  context: CodeRequestContext,
): Promise<AuthResult<null>> {
  return sendPhoneCode(phone, authCallOptions(context));
}

/** Checks the texted code; answers with the diner's new session. */
export async function checkCode(
  phone: string,
  code: string,
  addingToAccount: boolean,
  context: CodeRequestContext,
): Promise<AuthResult<Session>> {
  const { limiters } = context;
  if (!take(limiters.checkIp, limiters.checkPhone, phone, context)) {
    return { ok: false, error: 'too_many_attempts' };
  }
  return verifyPhoneCode(
    phone,
    code,
    addingToAccount ? 'phone_change' : 'sms',
    authCallOptions(context),
  );
}
