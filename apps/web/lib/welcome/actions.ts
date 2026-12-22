'use server';

import { PROMO_CONSENT_VERSIONS } from '@tekmadev/abar-shared/consent-wordings';
import {
  PhoneCodeVerifyInput,
  QrCode,
  SaveMyEmailInput,
  SignUpDetailsInput,
  Slug,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';

import { CodeRequestInput } from '@/lib/auth/code-request';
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
  writeSession,
} from '@/lib/auth/server';
import { type Session, sessionClaims } from '@/lib/auth/session';
import {
  claimOrderPerks,
  completeSignUp,
  createMergeTicket,
  getMyOrderPerks,
  getMyProfile,
  type MyProfile,
  redeemMergeTicket,
  saveMyEmail,
  UserApiError,
} from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { mergeAnonymousOrders } from '@/lib/orders/anonymous';
import { type ClaimNote, orderPath } from '@/lib/orders/paths';
import { reportServerError } from '@/lib/report-server-error';

import { QR_SOURCE_COOKIE } from './cookies';
import {
  type CodeResult,
  type DetailsDefaults,
  detailsDefaults,
  type FinishFailure,
  type VerifyResult,
} from './flow';

/**
 * The server actions of signing up for what an order gives (see flow.ts). Each is a public POST
 * endpoint: every input is checked here, the phone number always comes from Supabase's confirmed
 * account, whose order it is and what it gives are the database's to say, and no error reaches the
 * browser. Going to another page happens here too, in the same answer as the new session's cookie.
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
  const parsed = CodeRequestInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_phone' };
  const { phone, robotToken } = parsed.data;
  try {
    const session = await currentSession();
    const context = await requestContext();
    if (session === null || !addsPhone(session)) {
      const result = await sendCode(phone, null, context, robotToken);
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    }
    // Already connecting Google to this number's account (a resend): a sign-in code again.
    if (linkMatches(await readLink(), phone, sessionClaims(session)?.userId)) {
      const result = await sendCode(phone, null, context, robotToken);
      return result.ok ? { ok: true, linking: true } : { ok: false, error: result.error };
    }
    const result = await sendCode(phone, session, context, robotToken);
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

const OrderInput = z.strictObject({ restaurantSlug: Slug, orderId: Uuid });

/** The code, the order it is for, and the two boxes, which after Google come before the code. */
const CodeStepInput = PhoneCodeVerifyInput.extend({
  order: OrderInput,
  acceptTerms: z.boolean(),
  promoConsent: z.boolean(),
});

/**
 * The texted code: signs the diner in, or up. When their name and email are known by then, that is
 * all it takes: the order is claimed in the same step, and its page opens.
 */
export async function verifyCodeAction(input: unknown): Promise<VerifyResult> {
  const parsed = CodeStepInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_code' };
  let next: VerifyResult | string;
  try {
    next = await signInAndClaim(parsed.data);
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
  // Outside the try: a redirect leaves by throwing.
  return typeof next === 'string' ? redirect(next) : next;
}

/** The order's page once it is claimed, else what the details step needs, or what went wrong. */
async function signInAndClaim({
  phone,
  code,
  order,
  acceptTerms,
  promoConsent,
}: z.infer<typeof CodeStepInput>): Promise<VerifyResult | string> {
  const current = await currentSession();
  // Signed in with Google, and no number yet.
  const google = current !== null && addsPhone(current) ? sessionClaims(current) : null;
  const pending = google === null ? null : await readLink();
  const link = linkMatches(pending, phone, google?.userId) ? pending : null;
  // Linking: the code signs in to the number's own account, not adds it to this one.
  const result = await checkCode(
    phone,
    code,
    google !== null && link === null,
    await requestContext(),
  );
  if (!result.ok) return { ok: false, error: result.error };
  const session = result.value;
  await writeSession(session);
  // Orders placed before signing in, with an anonymous session, come along.
  await mergeAnonymousOrders(current, session, AREA);
  const googleLinked = link === null ? null : await connectGoogle(session, link.token);

  let profile: MyProfile | null;
  try {
    profile = await getMyProfile(session.accessToken);
  } catch (error) {
    // Signed in all the same: the details step just starts empty.
    after(() => reportServerError(error, AREA));
    return { ok: true, defaults: detailsDefaults(null, google), googleLinked };
  }
  const defaults = detailsDefaults(profile, google ?? sessionClaims(session));
  let answers = knownAnswers(profile, defaults, acceptTerms);
  if (answers === null && defaults.emailOnly) {
    // Only a gift asks for an email: a diner who had the one here before gets the points without.
    const asked = await getMyOrderPerks(session.accessToken, order.orderId).then(
      (perks) => perks?.needs === 'email',
      () => true,
    );
    if (!asked) answers = { kind: 'none' };
  }
  if (answers === null) return { ok: true, defaults, googleLinked };
  try {
    await saveAnswers(session, answers);
  } catch (error) {
    // The details step has the same answers, and a button to try again.
    after(() => reportServerError(error, AREA));
    return { ok: true, defaults, googleLinked };
  }
  return claimOrder(session, order, promoConsent, googleLinked);
}

/** Google moves to the number's own account. Without it the diner is signed in all the same. */
async function connectGoogle(session: Session, ticket: string): Promise<boolean> {
  await clearLink();
  try {
    return (await redeemMergeTicket(session.accessToken, ticket)).google_linked;
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return false;
  }
}

/** An account can do without an email, but a gift asks for one. */
const Details = SignUpDetailsInput.extend({ email: SaveMyEmailInput.shape.email });

/** What the last step saves: the sign-up, or only an email, or nothing that is not there already. */
type Answers =
  | { kind: 'details'; details: z.infer<typeof Details> }
  | { kind: 'email'; email: string }
  | { kind: 'none' };

/** The answers there are without asking, or null when the details step has to ask. */
function knownAnswers(
  profile: MyProfile | null,
  defaults: DetailsDefaults,
  acceptTerms: boolean,
): Answers | null {
  if (profile?.signedUp === true && profile.email !== null) return { kind: 'none' };
  if (defaults.emailOnly) {
    const email = SaveMyEmailInput.safeParse({ email: defaults.email });
    return email.success ? { kind: 'email', email: email.data.email } : null;
  }
  const { firstName, email, birthday } = defaults;
  const details = Details.safeParse({ firstName, email, birthday, acceptTerms });
  return details.success ? { kind: 'details', details: details.data } : null;
}

async function saveAnswers(session: Session, answers: Answers): Promise<void> {
  if (answers.kind === 'details') await completeSignUp(session.accessToken, answers.details);
  else if (answers.kind === 'email') await saveMyEmail(session.accessToken, answers.email);
}

/**
 * Makes the order the diner's and gives what it earns (`claim_order_perks` in docs/DATA_MODEL.md).
 * Answers its page, which says what they got, or has the button to try again.
 */
async function claimOrder(
  session: Session,
  { restaurantSlug, orderId }: z.infer<typeof OrderInput>,
  promoConsent: boolean,
  googleLinked: boolean | null = null,
): Promise<string> {
  let claim: ClaimNote | null = 'failed';
  try {
    const scanned = QrCode.safeParse((await cookies()).get(QR_SOURCE_COOKIE)?.value);
    const qrCode = scanned.success ? scanned.data : null;
    const result = await claimOrderPerks(
      session.accessToken,
      { orderId, promoConsent, qrCode },
      PROMO_CONSENT_VERSIONS,
    );
    if (result.ok) claim = 'claimed';
    // Cancelled meanwhile, for one: the order's page says what is left to say.
    else if (result.error === 'unavailable') claim = null;
  } catch (error) {
    after(() => reportServerError(error, AREA));
  }
  return orderPath(restaurantSlug, orderId, { claim, googleLinked });
}

const FinishInput = z.strictObject({
  order: OrderInput,
  promoConsent: z.boolean(),
  /** Whether the step asked only for an email (`DetailsDefaults.emailOnly`). */
  emailOnly: z.boolean(),
  details: z.unknown(),
});

const FIELDS = ['firstName', 'email', 'birthday', 'acceptTerms'] as const;

/** The last step: save the details, record the boxes, claim the order, and open its page. */
export async function finishClaimAction(input: unknown): Promise<FinishFailure> {
  const parsed = FinishInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid', fields: [] };
  const { order, promoConsent, emailOnly, details } = parsed.data;
  const typed = emailOnly
    ? SaveMyEmailInput.transform(({ email }): Answers => ({ kind: 'email', email }))
    : Details.transform((values): Answers => ({ kind: 'details', details: values }));
  const answers = typed.safeParse(details);
  if (!answers.success) {
    const { issues } = answers.error;
    const fields = FIELDS.filter((field) => issues.some((issue) => issue.path[0] === field));
    return { ok: false, error: 'invalid', fields };
  }
  let next: string;
  try {
    const session = await currentSession();
    if (session === null) return { ok: false, error: 'session_expired' };
    await saveAnswers(session, answers.data);
    next = await claimOrder(session, order, promoConsent);
  } catch (error) {
    if (error instanceof UserApiError) {
      if (error.failure === 'signed_out') return { ok: false, error: 'session_expired' };
      // The database refused a detail the shared schema let through (a name it rejects).
      if (error.failure === 'refused') {
        return { ok: false, error: 'invalid', fields: [emailOnly ? 'email' : 'firstName'] };
      }
    }
    after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
  redirect(next);
}

/**
 * One tap on the order's page, for a diner who has all it takes. A plain form: no script needed.
 */
export async function claimOrderAction(formData: FormData): Promise<void> {
  // By name: Next.js adds fields of its own to a form.
  const parsed = OrderInput.safeParse({
    restaurantSlug: formData.get('restaurantSlug'),
    orderId: formData.get('orderId'),
  });
  if (!parsed.success) redirect('/');
  const { restaurantSlug, orderId } = parsed.data;
  let next = orderPath(restaurantSlug, orderId, { claim: 'failed' });
  try {
    const session = await currentSession();
    if (session !== null) next = await claimOrder(session, parsed.data, false);
  } catch (error) {
    after(() => reportServerError(error, AREA));
  }
  redirect(next);
}

/**
 * "Not you? Sign out" on a reward's page (a plain form, no script): ends the session here and on
 * Supabase, then back to the restaurant's menu.
 */
export async function signOutToMenuAction(formData: FormData): Promise<void> {
  const session = await readSession();
  await clearSession();
  if (session !== null) {
    after(() => endSession(session.accessToken));
  }
  const slug = Slug.safeParse(formData.get('restaurant'));
  redirect(slug.success ? `/r/${slug.data}` : '/');
}
