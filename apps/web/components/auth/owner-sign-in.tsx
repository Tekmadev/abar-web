'use client';

import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';

import { sendOwnerCodeAction, verifyOwnerCodeAction } from '@/lib/orders-screen/actions';

import { PhoneSignIn } from './phone-sign-in';

export interface OwnerSignInProps {
  /** Over the phone field; leave it out when the page's own heading says it. */
  phoneTitle?: string;
  /** Why someone is back at the number, such as a sign-in that ended. */
  notice?: string | null;
  /** The person came here from another step of the page: the heading takes the focus. */
  focusOnShow?: boolean;
  /** Signed in on this browser, with the restaurants they run (none for a diner's account). */
  onVerified: (signedInAs: string | null, restaurants: ManagedRestaurant[]) => void;
}

/**
 * An owner or manager signs in with a texted code: to set up an Orders screen, and to open the
 * dashboard.
 */
export function OwnerSignIn({ onVerified, ...props }: OwnerSignInProps) {
  return (
    <PhoneSignIn
      {...props}
      sendCode={sendOwnerCodeAction}
      verifyCode={verifyOwnerCodeAction}
      onVerified={({ signedInAs, restaurants }) => {
        onVerified(signedInAs, restaurants);
      }}
    />
  );
}
