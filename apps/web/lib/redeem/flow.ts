import type {
  AddBillResult,
  CheckRewardResult,
  FindGuestResult,
  RedeemRewardResult,
  RedeemScreen,
  UndoBillResult,
  UnlockRedeemResult,
} from '@tekmadev/abar-shared/schemas';

/**
 * Staff redeem (orders.abar.food/redeem, D1 to D3), as plain data its page, its parts and its
 * server actions share. It runs on a browser that is an Orders screen already; a staff member
 * unlocks it with their PIN, and the database locks it again after five minutes without use.
 */

/** Nothing was decided: the network failed, or what was sent was not a PIN or a code. */
export interface RedeemUnavailable {
  ok: false;
  error: 'unavailable' | 'invalid';
}

export type RedeemScreenResult =
  { ok: true; screen: RedeemScreen } | { ok: false; error: 'signed_out' | 'unavailable' };

export type UnlockActionResult = UnlockRedeemResult | RedeemUnavailable;
export type CheckActionResult = CheckRewardResult | RedeemUnavailable;
export type RedeemActionResult = RedeemRewardResult | RedeemUnavailable;
export type FindGuestActionResult = FindGuestResult | RedeemUnavailable;
export type AddBillActionResult = AddBillResult | RedeemUnavailable;
export type UndoBillActionResult = UndoBillResult | RedeemUnavailable;
