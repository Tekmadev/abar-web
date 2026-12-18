import 'server-only';

import {
  CheckRewardResult,
  type RedeemRewardInput,
  RedeemRewardResult,
  RedeemScreen,
  UnlockRedeemResult,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { parse, request } from '@/lib/auth/user-api';

/**
 * Staff redeem's database calls (docs/DATA_MODEL.md, "Staff and redeeming"), as the Orders
 * screen's own session. Postgres decides everything: the PIN, the reward's rules, the limits.
 * Failures throw a `UserApiError` (lib/auth/user-api.ts).
 */

const call = (name: string, accessToken: string, body: Record<string, unknown> = {}) =>
  request(`rpc/${name}`, accessToken, { method: 'POST', body });

/** What the redeem screen starts with, or null when the session is not an active screen. */
export async function getRedeemScreen(accessToken: string): Promise<RedeemScreen | null> {
  const answer = await call('get_redeem_screen', accessToken);
  return parse(RedeemScreen.nullable(), answer, 'get_redeem_screen');
}

/** Unlocks the screen for the staff member with this PIN. */
export async function unlockRedeem(accessToken: string, pin: string): Promise<UnlockRedeemResult> {
  const answer = await call('unlock_redeem', accessToken, { p_pin: pin });
  return parse(UnlockRedeemResult, answer, 'unlock_redeem');
}

/** Locks the screen: the next person needs their PIN. */
export async function lockRedeem(accessToken: string): Promise<boolean> {
  return parse(z.boolean(), await call('lock_redeem', accessToken), 'lock_redeem');
}

/** Whether a code can be redeemed now, without redeeming it. */
export async function checkReward(accessToken: string, code: string): Promise<CheckRewardResult> {
  const answer = await call('check_reward', accessToken, { p_code: code });
  return parse(CheckRewardResult, answer, 'check_reward');
}

/** Redeems a code, once. */
export async function redeemReward(
  accessToken: string,
  input: RedeemRewardInput,
): Promise<RedeemRewardResult> {
  const answer = await call('redeem_reward', accessToken, {
    p_code: input.code,
    p_min_spend_confirmed: input.minSpendConfirmed,
  });
  return parse(RedeemRewardResult, answer, 'redeem_reward');
}
