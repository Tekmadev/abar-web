'use server';

import { PROMO_CONSENT_VERSIONS } from '@tekmadev/abar-shared/consent-wordings';
import {
  PhoneCodeRequestInput,
  PhoneCodeVerifyInput,
  QrCode,
  SignUpDetailsInput,
  Slug,
} from '@tekmadev/abar-shared/schemas';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';

import { checkCode, type CodeRequestContext, createCodeLimiters, sendCode } from '@/lib/auth/codes';
import { endSession } from '@/lib/auth/gotrue';
import { clearSession, currentSession, readSession, writeSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { claimWelcome, completeSignUp, getMyProfile, UserApiError } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { reportServerError } from '@/lib/report-server-error';

import { QR_SOURCE_COOKIE } from './cookies';
import {
  type CodeResult,
  detailsDefaults,
  finishFromClaim,
  type FinishResult,
  type VerifyResult,
} from './flow';

/**
 * The welcome gift's server actions (see flow.ts). Each is a public POST endpoint: every input
 * is checked here, the phone number always comes from Supabase's confirmed account, and none
 * throws to the browser.
 */

const AREA = 'welcome';

/** Code requests and checks, counted for as long as this server instance lives (codes.ts). */
const limiters = createCodeLimiters();

async function requestContext(): Promise<CodeRequestContext> {
  const env = readAuthEnv();
  const ip = env.VERCEL ? ((await headers()).get('x-real-ip') ?? undefined) : undefined;
  return { env, ip, limiters, now: Date.now() };
}

/** True when this session signed in without a phone (Google): a code then adds the number. */
function addsPhone(session: Awaited<ReturnType<typeof readSession>>): boolean {
  if (session === null) return false;
  const claims = sessionClaims(session);
  return claims !== null && !claims.isAnonymous && claims.phone === null;
}

export async function sendCodeAction(input: unknown): Promise<CodeResult> {
  const parsed = PhoneCodeRequestInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_phone' };
  try {
    const session = await currentSession();
    const result = await sendCode(
      parsed.data.phone,
      addsPhone(session) ? session : null,
      await requestContext(),
    );
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

export async function verifyCodeAction(input: unknown): Promise<VerifyResult> {
  const parsed = PhoneCodeVerifyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_code' };
  try {
    const current = await currentSession();
    const result = await checkCode(
      parsed.data.phone,
      parsed.data.code,
      addsPhone(current),
      await requestContext(),
    );
    if (!result.ok) return { ok: false, error: result.error };
    await writeSession(result.value);
    let profile = null;
    try {
      profile = await getMyProfile(result.value.accessToken);
    } catch (error) {
      // Signed in all the same: the details step just starts empty.
      after(() => reportServerError(error, AREA));
    }
    return { ok: true, defaults: detailsDefaults(profile, sessionClaims(result.value)) };
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

const FinishInput = z.strictObject({
  restaurantSlug: Slug,
  details: SignUpDetailsInput,
  promoConsent: z.boolean(),
});

const FIELDS = ['firstName', 'email', 'birthday', 'acceptTerms'] as const;

/** The last step: save the details, record the boxes, and claim the gift. */
export async function finishClaimAction(input: unknown): Promise<FinishResult> {
  const parsed = FinishInput.safeParse(input);
  if (!parsed.success) {
    const fields = FIELDS.filter((field) =>
      parsed.error.issues.some((issue) => issue.path[0] === 'details' && issue.path[1] === field),
    );
    return { ok: false, error: 'invalid', fields };
  }
  const { restaurantSlug, details, promoConsent } = parsed.data;
  try {
    const session = await currentSession();
    if (session === null) return { ok: false, error: 'session_expired' };
    await completeSignUp(session.accessToken, details);
    const scanned = QrCode.safeParse((await cookies()).get(QR_SOURCE_COOKIE)?.value);
    const claim = await claimWelcome(
      session.accessToken,
      { restaurantSlug, promoConsent, qrCode: scanned.success ? scanned.data : null },
      PROMO_CONSENT_VERSIONS,
    );
    return finishFromClaim(claim);
  } catch (error) {
    if (error instanceof UserApiError) {
      if (error.failure === 'signed_out') return { ok: false, error: 'session_expired' };
      // The database refused a detail the shared schema let through (an email it rejects).
      if (error.failure === 'refused') return { ok: false, error: 'invalid', fields: ['email'] };
    }
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

/** "Not you? Sign out": ends the session here and on Supabase. */
export async function signOutAction(): Promise<void> {
  const session = await readSession();
  await clearSession();
  if (session !== null) {
    after(() => endSession(session.accessToken));
  }
}

/** Sign out from a reward page (a plain form, no script): then back to the restaurant's menu. */
export async function signOutToMenuAction(formData: FormData): Promise<void> {
  await signOutAction();
  const slug = Slug.safeParse(formData.get('restaurant'));
  redirect(slug.success ? `/r/${slug.data}` : '/');
}
