import { formatNanp } from '@tekmadev/abar-shared/phone';
import type {
  CloseGroupResult,
  ManagedRestaurant,
  OrdersBoard,
  SetGroupMemberPaidResult,
  SetOrderStatusResult,
} from '@tekmadev/abar-shared/schemas';

import type { AuthError } from '@/lib/auth/gotrue';
import type { SessionClaims } from '@/lib/auth/session';

/**
 * The Orders screen (orders.abar.food, D1), as plain data its page, its parts and its server
 * actions share.
 *
 * A browser is either a screen already (its own session in `abar_device`), or it is being set
 * up: an owner or manager signs in with a texted code, picks the restaurant, names the screen
 * and taps "Use this device as the Orders screen". Their own sign-in then ends on this device.
 */

/** Where the page starts when this browser is not a screen yet. */
export type SetupStart =
  | { step: 'phone' }
  | { step: 'choose'; signedInAs: string | null; restaurants: ManagedRestaurant[] };

/** The name in "Signed in as": the phone number, else the sign-in email. */
export function signedInLabel(claims: SessionClaims | null): string | null {
  if (claims === null) return null;
  const phone = claims.phone;
  if (phone !== null) {
    return phone.startsWith('1') && phone.length === 11
      ? `+1 ${formatNanp(phone.slice(1))}`
      : `+${phone}`;
  }
  return claims.email;
}

export type OwnerCodeResult = { ok: true } | { ok: false; error: AuthError };

export type OwnerVerifyResult =
  | { ok: true; signedInAs: string | null; restaurants: ManagedRestaurant[] }
  | { ok: false; error: AuthError };

export type PairDeviceError =
  /** The person's sign-in is gone: start again with the number. */
  | 'signed_out'
  /** Not an owner or manager of that restaurant any more. */
  | 'not_allowed'
  | 'invalid'
  | 'unavailable';

export type PairDeviceResult = { ok: true } | { ok: false; error: PairDeviceError };

/** `signed_out`: this browser is no longer a screen (signed out here, or by the owner). */
export type BoardResult =
  { ok: true; board: OrdersBoard } | { ok: false; error: 'signed_out' | 'unavailable' };

/** The screen's own reasons for doing nothing, next to the database's. */
interface ScreenUnavailable {
  ok: false;
  error: 'signed_out' | 'unavailable' | 'invalid';
}

export type OrderStatusActionResult = SetOrderStatusResult | ScreenUnavailable;
export type GroupPaidActionResult = SetGroupMemberPaidResult | ScreenUnavailable;
export type CloseGroupActionResult = CloseGroupResult | ScreenUnavailable;

/** The screen's access token for Realtime, and when it expires (seconds since 1970). */
export type RealtimeTokenResult =
  | { ok: true; token: string; expiresAt: number }
  | { ok: false; error: 'signed_out' | 'unavailable' };
