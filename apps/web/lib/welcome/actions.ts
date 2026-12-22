'use server';

import { PROMO_CONSENT_VERSIONS } from '@tekmadev/abar-shared/consent-wordings';
import {
  PhoneCodeRequestInput,
  PhoneCodeVerifyInput,
  QrCode,
  SaveMyEmailInput,
  SignUpDetailsInput,
  Slug,
} from '@tekmadev/abar-shared/schemas';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';

import {
  checkCode,
  type CodeRequestContext,
  createCodeLimiters,
  sendCode,
  sendSignInCode,
} from '@/lib/auth/codes';
import { endSession } from '@/lib/auth/gotrue';
import { linkMatches } from '@/lib/auth/link';
import {
  clearLink,
  clearSession,
  currentSession,
  readLink,
  readSession,
  writeLink,
  writeLinked,
  writeSession,
} from '@/lib/auth/server';
import { type Session, sessionClaims } from '@/lib/auth/session';
import {
  claimWelcome,
  completeSignUp,
  createMergeTicket,
  getMyProfile,
  redeemMergeTicket,
  saveMyEmail,
  UserApiError,
} from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { mergeAnonymousOrders } from '@/lib/orders/anonymous';
import { reportServerError } from '@/lib/report-server-error';

import { QR_SOURCE_COOKIE } from './cookies';
import {
  type CodeResult,
  detailsDefaults,
  type EmailState,
  finishFromClaim,
  type FinishResult,
  signedInName,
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
  const { phone } = parsed.data;
  try {
    const session = await currentSession();
    const context = await requestContext();
    if (session === null || !addsPhone(session)) {
      const result = await sendCode(phone, null, context);
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    }
    // Already connecting Google to this number's account (a resend): a sign-in code again.
    if (linkMatches(await readLink(), phone, sessionClaims(session)?.userId)) {
      const result = await sendCode(phone, null, context);
      return result.ok ? { ok: true, linking: true } : { ok: false, error: result.error };
    }
    const result = await sendCode(phone, session, context);
    if (result.ok) return { ok: true };
    if (result.error === 'phone_exists') return await startLink(session, phone, context);
    return { ok: false, error: result.error };
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

/**
 * After Google, the number typed already has an account: make a merge ticket as the Google
 * account and text a sign-in code to the number. Its code then signs in to that account, which
 * takes over the Google sign-in (verifyCodeAction). Where no ticket can be made (an account with
 * more than Google, such as a restaurant's), the number is refused as before.
 */
async function startLink(
  session: Session,
  phone: string,
  context: CodeRequestContext,
): Promise<CodeResult> {
  const userId = sessionClaims(session)?.userId;
  if (userId === undefined) return { ok: false, error: 'phone_exists' };
  let token: string;
  try {
    token = await createMergeTicket(session.accessToken);
  } catch (error) {
    // `signed_out`: the account is not one that signed in only with Google.
    if (!(error instanceof UserApiError && error.failure === 'signed_out')) {
      after(() => reportServerError(error, AREA));
    }
    return { ok: false, error: 'phone_exists' };
  }
  await writeLink({ token, phone, userId });
  // The request was counted already, and the attempt to add the number texted nothing.
  const sent = await sendSignInCode(phone, context);
  return sent.ok ? { ok: true, linking: true } : { ok: false, error: sent.error };
}

export async function verifyCodeAction(input: unknown): Promise<VerifyResult> {
  const parsed = PhoneCodeVerifyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_code' };
  const { phone, code } = parsed.data;
  try {
    const current = await currentSession();
    const adding = addsPhone(current);
    const pending = adding ? await readLink() : null;
    const link =
      current !== null && linkMatches(pending, phone, sessionClaims(current)?.userId)
        ? pending
        : null;
    // Linking: the code signs in to the number's own account, not adds it to this one.
    const result = await checkCode(phone, code, adding && link === null, await requestContext());
    if (!result.ok) return { ok: false, error: result.error };
    await writeSession(result.value);
    // Orders placed before signing in, with an anonymous session, come along.
    await mergeAnonymousOrders(current, result.value, AREA);
    let googleLinked: boolean | null = null;
    if (link !== null) {
      await clearLink();
      googleLinked = false;
      try {
        googleLinked = (await redeemMergeTicket(result.value.accessToken, link.token))
          .google_linked;
      } catch (error) {
        // Signed in to the number's account all the same; Google stays a separate account.
        after(() => reportServerError(error, AREA));
      }
      await writeLinked(googleLinked);
    }
    let profile = null;
    try {
      profile = await getMyProfile(result.value.accessToken);
    } catch (error) {
      // Signed in all the same: the details step just starts empty.
      after(() => reportServerError(error, AREA));
    }
    const claims = sessionClaims(result.value);
    const defaults = detailsDefaults(profile, claims);
    return googleLinked === null
      ? { ok: true, defaults }
      : { ok: true, defaults, link: { googleLinked, signedInAs: signedInName(defaults, claims) } };
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

const FinishInput = z.strictObject({
  restaurantSlug: Slug,
  // The email is asked for later, on the gift's page (saveEmailAction).
  details: SignUpDetailsInput.omit({ email: true }),
  promoConsent: z.boolean(),
});

const FIELDS = ['firstName', 'birthday', 'acceptTerms'] as const;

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
    await completeSignUp(session.accessToken, { ...details, email: null });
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
      // The database refused a detail the shared schema let through (a name it rejects).
      if (error.failure === 'refused') {
        return { ok: false, error: 'invalid', fields: ['firstName'] };
      }
    }
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

/**
 * The email form on a new gift's page (`useActionState`), which also works before the page's
 * scripts have loaded. A diner whose session ended reads that it could not be saved.
 */
export async function saveEmailAction(
  _previous: EmailState,
  formData: FormData,
): Promise<EmailState> {
  const typed = formData.get('email');
  const email = typeof typed === 'string' ? typed.trim() : '';
  const parsed = SaveMyEmailInput.safeParse({ email });
  if (!parsed.success) return { status: 'failed', error: 'invalid', email };
  try {
    const session = await currentSession();
    if (session === null) return { status: 'failed', error: 'unavailable', email };
    await saveMyEmail(session.accessToken, parsed.data.email);
    return { status: 'saved', email };
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'refused') {
      return { status: 'failed', error: 'invalid', email };
    }
    after(() => reportServerError(error, AREA));
    return { status: 'failed', error: 'unavailable', email };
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
