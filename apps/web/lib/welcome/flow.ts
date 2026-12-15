import type { ClaimWelcomeResult } from '@tekmadev/abar-shared/schemas';

import type { AuthError } from '@/lib/auth/gotrue';
import { firstNameFrom, type SessionClaims } from '@/lib/auth/session';
import type { MyProfile } from '@/lib/auth/user-api';

/**
 * The welcome gift's sign-up (A2), as plain data the claim screen and its server actions share.
 *
 * 1. `phone`: the diner types a mobile number (or chooses Google), and gets a texted code.
 * 2. `code`: the code signs them in, or up; after Google it adds the number to that account.
 * 3. `details`: first name, email (required), birthday (optional), the terms box (required) and
 *    the offers box (optional), then the gift.
 *
 * A diner who is already signed in starts at `details`, or at `add_phone` after Google.
 */
export type WelcomeStep = 'phone' | 'add_phone' | 'details';

/** What the details step starts with: what the account already knows. */
export interface DetailsDefaults {
  firstName: string;
  email: string;
  birthday: { month: number; day: number } | null;
}

export interface WelcomeStart {
  step: WelcomeStep;
  defaults: DetailsDefaults;
  /** The name to show in "Signed in as", or null when signed out. */
  signedInAs: string | null;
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
  };
}

/** Where the claim screen starts for this diner. */
export function welcomeStart(
  claims: SessionClaims | null,
  profile: MyProfile | null,
): WelcomeStart {
  const defaults = detailsDefaults(profile, claims);
  if (claims === null || claims.isAnonymous) {
    return { step: 'phone', defaults, signedInAs: null };
  }
  const signedInAs = defaults.firstName !== '' ? defaults.firstName : (claims.email ?? null);
  return { step: claims.phone === null ? 'add_phone' : 'details', defaults, signedInAs };
}

/** What sending or checking a code answers the screen. */
export type CodeResult = { ok: true } | { ok: false; error: AuthError };

export type VerifyResult =
  { ok: true; defaults: DetailsDefaults } | { ok: false; error: AuthError };

/** Why the last step did not give a gift, for the screen. */
export type FinishError =
  /** A field is wrong; `fields` names them. */
  | 'invalid'
  /** Signed out meanwhile: start again from the phone step. */
  | 'session_expired'
  | 'claimed_on_another_account'
  | 'no_offer'
  | 'unavailable_restaurant'
  /** Anything else: try again. */
  | 'unavailable';

export type FinishResult =
  | { ok: true; rewardPath: string; isNew: boolean }
  | { ok: false; error: FinishError; fields?: string[] };

/**
 * A reward's page. `note` says how the diner got there: `new`, just claimed ("Your gift is
 * ready"); `again`, claimed before ("You already have this gift"); null, any other way.
 */
export function rewardPath(rewardId: string, note: 'new' | 'again' | null): string {
  return `/rewards/${rewardId}${note === null ? '' : `?${note}=1`}`;
}

/** What a `claim_welcome` answer means for the screen. */
export function finishFromClaim(claim: ClaimWelcomeResult): FinishResult {
  switch (claim.result) {
    case 'claimed':
    case 'already_claimed':
      return claim.reward_id === null
        ? { ok: false, error: 'unavailable' }
        : {
            ok: true,
            rewardPath: rewardPath(claim.reward_id, claim.result === 'claimed' ? 'new' : 'again'),
            isNew: claim.result === 'claimed',
          };
    case 'claimed_on_another_account':
      return { ok: false, error: 'claimed_on_another_account' };
    case 'no_offer':
      return { ok: false, error: 'no_offer' };
    case 'unavailable':
      return { ok: false, error: 'unavailable_restaurant' };
    case 'sign_up_needed':
      // complete_sign_up ran first, so this should not happen; asking again is safe.
      return { ok: false, error: 'unavailable' };
  }
}
