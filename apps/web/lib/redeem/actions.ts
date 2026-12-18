'use server';

import { RedeemRewardInput, StaffPin } from '@tekmadev/abar-shared/schemas';
import { after } from 'next/server';

import { UserApiError } from '@/lib/auth/user-api';
import { currentDevice } from '@/lib/orders-screen/server';
import { reportServerError } from '@/lib/report-server-error';

import { checkReward, getRedeemScreen, lockRedeem, redeemReward, unlockRedeem } from './api';
import type {
  CheckActionResult,
  RedeemActionResult,
  RedeemScreenResult,
  UnlockActionResult,
} from './flow';

/**
 * Staff redeem's server actions (flow.ts). Each is a public POST endpoint: every input is checked
 * here, Postgres decides who may do what, and none throws to the browser. A PIN is never logged,
 * reported or kept.
 */

const AREA = 'redeem';

interface NotDone {
  ok: false;
  error: 'signed_out' | 'unavailable';
}

/** Runs a call as this browser's Orders screen. */
async function asScreen<T>(run: (accessToken: string) => Promise<T>): Promise<T | NotDone> {
  try {
    const device = await currentDevice();
    if (device === null) return { ok: false, error: 'signed_out' };
    return await run(device.accessToken);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { ok: false, error: 'signed_out' };
    }
    // The network at the restaurant drops now and then: not worth a report each time. An answer
    // that does not match the schema is, and carries its cause.
    const offline =
      error instanceof UserApiError &&
      error.failure === 'unavailable' &&
      !(error.cause instanceof Error && error.cause.name === 'ZodError');
    if (!offline) after(() => reportServerError(error, AREA));
    return { ok: false, error: 'unavailable' };
  }
}

/** The screen again: who it is unlocked for, and today's redemptions. */
export async function loadRedeemScreenAction(): Promise<RedeemScreenResult> {
  return asScreen<RedeemScreenResult>(async (accessToken) => {
    const screen = await getRedeemScreen(accessToken);
    return screen === null ? { ok: false, error: 'signed_out' } : { ok: true, screen };
  });
}

/** "Unlock", with a staff member's PIN. */
export async function unlockRedeemAction(pin: unknown): Promise<UnlockActionResult> {
  const parsed = StaffPin.safeParse(pin);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen((accessToken) => unlockRedeem(accessToken, parsed.data));
}

/** "Lock", and leaving the page. If the network is down, the database locks it by itself. */
export async function lockRedeemAction(): Promise<void> {
  await asScreen(lockRedeem);
}

/** "Check code": what the guest's code stands for, and whether it can be used now. */
export async function checkRewardAction(code: unknown): Promise<CheckActionResult> {
  const parsed = RedeemRewardInput.safeParse({ code });
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen((accessToken) => checkReward(accessToken, parsed.data.code));
}

/** "Redeem". Once: a second try hears that the reward is used. */
export async function redeemRewardAction(input: unknown): Promise<RedeemActionResult> {
  const parsed = RedeemRewardInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen((accessToken) => redeemReward(accessToken, parsed.data));
}
