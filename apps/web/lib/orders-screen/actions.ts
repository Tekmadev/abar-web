'use server';

import {
  DeviceLabel,
  PhoneCodeVerifyInput,
  SetGroupMemberPaidInput,
  SetOrderStatusInput,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { z } from 'zod';

import { CodeRequestInput } from '@/lib/auth/code-request';
import {
  authCallOptions,
  checkCode,
  type CodeRequestContext,
  createCodeLimiters,
  sendCode,
} from '@/lib/auth/codes';
import { endSession, signInAnonymously } from '@/lib/auth/gotrue';
import { clearSession, currentSession, readSession, writeSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { UserApiError } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { sendOrderAlert } from '@/lib/push/order-alerts';
import { reportServerError } from '@/lib/report-server-error';

import {
  closeGroup,
  completeDevicePairing,
  getManagedRestaurants,
  getOrdersBoard,
  leaveOrdersScreen,
  setGroupMemberPaid,
  setOrderStatus,
  startDevicePairing,
} from './api';
import { REALTIME_TOKEN_MIN_SECONDS } from './device-session';
import type {
  BoardResult,
  CloseGroupActionResult,
  GroupPaidActionResult,
  OrderStatusActionResult,
  OwnerCodeResult,
  OwnerVerifyResult,
  PairDeviceResult,
  RealtimeTokenResult,
} from './flow';
import { signedInLabel } from './flow';
import { clearDevice, currentDevice, readDevice, writeDevice } from './server';

/**
 * The Orders screen's server actions (flow.ts). Each is a public POST endpoint: every input is
 * checked here, Postgres decides who may do what, and none throws to the browser.
 */

const AREA = 'orders-screen';

/** Code requests and checks, counted for as long as this server instance lives (codes.ts). */
const limiters = createCodeLimiters();

async function requestContext(): Promise<CodeRequestContext> {
  const env = readAuthEnv();
  const ip = env.VERCEL ? ((await headers()).get('x-real-ip') ?? undefined) : undefined;
  return { env, ip, limiters, now: Date.now() };
}

function report(error: unknown): void {
  after(() => reportServerError(error, AREA));
}

/** An owner or manager signing in on the screen: texts a code to their number. */
export async function sendOwnerCodeAction(input: unknown): Promise<OwnerCodeResult> {
  const parsed = CodeRequestInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_phone' };
  try {
    const { phone, robotToken } = parsed.data;
    const result = await sendCode(phone, null, await requestContext(), robotToken);
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  } catch (error) {
    report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** Checks the code, signs the person in here, and lists the restaurants they run. */
export async function verifyOwnerCodeAction(input: unknown): Promise<OwnerVerifyResult> {
  const parsed = PhoneCodeVerifyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_code' };
  try {
    const { phone, code } = parsed.data;
    const result = await checkCode(phone, code, false, await requestContext());
    if (!result.ok) return { ok: false, error: result.error };
    await writeSession(result.value);
    const restaurants = await getManagedRestaurants(result.value.accessToken);
    return {
      ok: true,
      signedInAs: signedInLabel(sessionClaims(result.value)),
      restaurants,
    };
  } catch (error) {
    report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** "Use another account": ends the person's sign-in on this browser. */
export async function signOutOwnerAction(): Promise<void> {
  try {
    const session = await readSession();
    await clearSession();
    if (session !== null) await endSession(session.accessToken);
  } catch (error) {
    report(error);
  }
}

const PairInput = z.strictObject({ restaurantId: Uuid, label: DeviceLabel });

/**
 * "Use this device as the Orders screen". The person asks the database for a one-time code
 * (`start_device_pairing`), a new anonymous session redeems it (`complete_device_pairing`) and
 * becomes the screen, kept in its own cookie. The person's own sign-in then ends here, so staff
 * at the screen cannot act as the owner.
 */
export async function pairDeviceAction(input: unknown): Promise<PairDeviceResult> {
  const parsed = PairInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  try {
    const owner = await currentSession();
    const claims = owner === null ? null : sessionClaims(owner);
    if (owner === null || claims === null || claims.isAnonymous) {
      return { ok: false, error: 'signed_out' };
    }
    let code: string;
    try {
      code = await startDevicePairing(
        owner.accessToken,
        parsed.data.restaurantId,
        parsed.data.label,
      );
    } catch (error) {
      if (error instanceof UserApiError && error.failure === 'signed_out') {
        return { ok: false, error: 'not_allowed' };
      }
      throw error;
    }
    const screen = await signInAnonymously(authCallOptions(await requestContext()));
    if (!screen.ok) return { ok: false, error: 'unavailable' };
    const paired = await completeDevicePairing(screen.value.accessToken, code);
    if (!paired.ok) {
      after(() => endSession(screen.value.accessToken));
      return { ok: false, error: 'unavailable' };
    }
    await writeDevice(screen.value);
    await clearSession();
    after(() => endSession(owner.accessToken));
    return { ok: true };
  } catch (error) {
    report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** The board again: after a Realtime message, on reconnecting, and every little while. */
export async function loadBoardAction(): Promise<BoardResult> {
  try {
    const device = await currentDevice();
    if (device === null) return { ok: false, error: 'signed_out' };
    const board = await getOrdersBoard(device.accessToken);
    return board === null ? { ok: false, error: 'signed_out' } : { ok: true, board };
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { ok: false, error: 'signed_out' };
    }
    // The network at the restaurant drops now and then: not worth a report each time.
    if (!(error instanceof UserApiError && error.failure === 'unavailable')) report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** Runs one step as this screen. A screen signed out, or a network that fails, is an answer. */
async function asScreen<T>(
  step: (accessToken: string) => Promise<T>,
): Promise<T | { ok: false; error: 'signed_out' | 'unavailable' }> {
  try {
    const device = await currentDevice();
    if (device === null) return { ok: false, error: 'signed_out' };
    return await step(device.accessToken);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { ok: false, error: 'signed_out' };
    }
    if (!(error instanceof UserApiError && error.failure === 'unavailable')) report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/**
 * Accept, Mark ready, Served, or Cancel with a reason: one step from what the screen showed. The
 * guest's phone is told after the screen has its answer (lib/push/order-alerts.ts).
 */
export async function setOrderStatusAction(input: unknown): Promise<OrderStatusActionResult> {
  const parsed = SetOrderStatusInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen(async (accessToken) => {
    const result = await setOrderStatus(accessToken, parsed.data);
    if (result.ok) {
      const { id, status } = result.order;
      after(() => sendOrderAlert(id, status));
    }
    return result;
  });
}

/** Ticks a guest's part of their group's bill as paid, or takes the tick back. */
export async function setGroupMemberPaidAction(input: unknown): Promise<GroupPaidActionResult> {
  const parsed = SetGroupMemberPaidInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen((accessToken) => setGroupMemberPaid(accessToken, parsed.data));
}

/** "Close group": the table has left. */
export async function closeGroupAction(groupId: unknown): Promise<CloseGroupActionResult> {
  const parsed = Uuid.safeParse(groupId);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  return asScreen((accessToken) => closeGroup(accessToken, parsed.data));
}

/**
 * The screen's access token, for Realtime in the page's scripts (docs/OPEN_QUESTIONS.md, Q70):
 * refreshed first when it has less than five minutes left. The refresh token never leaves the
 * server.
 */
export async function realtimeTokenAction(): Promise<RealtimeTokenResult> {
  try {
    const device = await currentDevice(REALTIME_TOKEN_MIN_SECONDS);
    if (device === null) return { ok: false, error: 'signed_out' };
    return { ok: true, token: device.accessToken, expiresAt: device.expiresAt };
  } catch (error) {
    report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** "Sign out this screen": the screen stops, and this browser forgets it. */
export async function leaveScreenAction(): Promise<void> {
  try {
    const device = await readDevice();
    await clearDevice();
    if (device !== null) {
      try {
        await leaveOrdersScreen(device.accessToken);
      } catch (error) {
        // Already signed out elsewhere: the cookie is gone all the same.
        if (!(error instanceof UserApiError && error.failure === 'signed_out')) report(error);
      }
      after(() => endSession(device.accessToken));
    }
  } catch (error) {
    report(error);
  }
}

/** A screen signed out elsewhere: this browser forgets it, to be set up again. */
export async function forgetScreenAction(): Promise<void> {
  try {
    await clearDevice();
  } catch (error) {
    report(error);
  }
}
