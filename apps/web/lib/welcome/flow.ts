import type { AuthError } from '@/lib/auth/gotrue';
import { firstNameFrom, type SessionClaims } from '@/lib/auth/session';
import type { MyProfile } from '@/lib/auth/user-api';

/**
 * Signing up for what an order gives (A2), the restaurant's welcome gift and its points, as plain
 * data the claim screen and its server actions share.
 *
 * 1. `phone`: the diner types a mobile number (or chooses Google), and gets a texted code.
 *    `add_phone`, after Google: only the number is left, with the two boxes under it.
 * 2. `code`: the code signs them in, or up; after Google it adds the number to that account, or,
 *    when the number already has an account, signs in to it and connects Google to it. A diner whose
 *    name and email are known by then, from an earlier sign-up or from Google, is done.
 * 3. `details`: first name, email, birthday (optional), the terms box (required) and the offers box
 *    (optional). Only the email, for an account that signed up without one.
 *
 * Then the order is claimed, and its page says what the diner got.
 */
export type WelcomeStep = 'phone' | 'add_phone' | 'details';

/** What the details step starts with: what the account already knows. */
export interface DetailsDefaults {
  firstName: string;
  email: string;
  birthday: { month: number; day: number } | null;
  /** The account signed up before, without an email: nothing else is asked. */
  emailOnly: boolean;
}

export interface WelcomeStart {
  step: WelcomeStep;
  defaults: DetailsDefaults;
}

/** The details step's fields from the diner's profile, or from what Google gave. */
export function detailsDefaults(
  profile: MyProfile | null,
  claims: SessionClaims | null,
): DetailsDefaults {
  return {
    firstName: profile?.firstName ?? firstNameFrom(claims?.providerName ?? null),
    email: profile?.email ?? claims?.email ?? '',
    birthday: profile?.birthday ?? null,
    emailOnly: profile !== null && profile.signedUp && profile.email === null,
  };
}

/** Where the claim screen starts for this diner. */
export function welcomeStart(
  claims: SessionClaims | null,
  profile: MyProfile | null,
): WelcomeStart {
  const defaults = detailsDefaults(profile, claims);
  if (claims === null || claims.isAnonymous) return { step: 'phone', defaults };
  return { step: claims.phone === null ? 'add_phone' : 'details', defaults };
}

/**
 * The words of the steps (`orderPerksEn.signUp`), which stay out of every other page's scripts.
 * `finish` is the last button, by what there is to get.
 */
export type SignUpWords = Record<
  'title' | 'body' | 'phoneBody' | 'numberHasAccount' | 'emailTitle' | 'emailBody' | 'finish',
  string
> & {
  /** "From Google: Sam, sam@example.com", after Google; else null. */
  fromGoogle: string | null;
};

/**
 * What sending a code answers the screen. `linking`: after Google, the number already had an
 * account, so the code signs in to that account and connects Google to it (lib/auth/link.ts).
 */
export type CodeResult = { ok: true; linking?: true } | { ok: false; error: AuthError };

/**
 * What checking a code answers when there are details left to ask; otherwise the action goes to the
 * order's page itself. `googleLinked`, after a code sent while `linking`: whether Google now opens
 * this account; else null.
 */
export type VerifyResult =
  | { ok: true; defaults: DetailsDefaults; googleLinked: boolean | null }
  | { ok: false; error: AuthError };

/** Why the last step did not go through, for the screen. When it does, the action leaves the page. */
export interface FinishFailure {
  ok: false;
  error:
    /** A field is wrong; `fields` names them. */
    | 'invalid'
    /** Signed out meanwhile: start again from the phone step. */
    | 'session_expired'
    /** Anything else: try again. */
    | 'unavailable';
  fields?: string[];
}

/** One of the diner's rewards (A3). */
export function rewardPath(rewardId: string): string {
  return `/rewards/${rewardId}`;
}
