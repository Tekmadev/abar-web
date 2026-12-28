'use server';

import { PhoneCodeVerifyInput } from '@tekmadev/abar-shared/schemas';
import { headers } from 'next/headers';
import { after } from 'next/server';

import { CodeRequestInput } from '@/lib/auth/code-request';
import { checkCode, type CodeRequestContext, createCodeLimiters, sendCode } from '@/lib/auth/codes';
import { endSession } from '@/lib/auth/gotrue';
import { clearSession, readSession } from '@/lib/auth/server';
import { type Session, sessionClaims } from '@/lib/auth/session';
import { deleteMyAccount, getAccountDeletion, UserApiError } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { reportServerError } from '@/lib/report-server-error';

import type {
  DeleteAccountActionResult,
  DeletionStep,
  DeletionStepResult,
  SendDeletionCodeResult,
  VerifyDeletionCodeResult,
} from './deletion-flow';
import { clearLeaving, readLeaving, writeLeaving } from './leaving';

/**
 * The server actions of `/delete-account` (deletion-flow.ts). Each is a public POST endpoint: a
 * number is only ever deleted by the sign-in its texted code gave, kept in a cookie of this page
 * (leaving.ts); what is in the way, and what goes, are the database's to say
 * (`delete_my_account`), and no error reaches the browser.
 */

const AREA = 'account-deletion';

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

/** The database no longer takes this sign-in: it ended, or its account is gone already. */
function signedOut(error: unknown): boolean {
  return error instanceof UserApiError && error.failure === 'signed_out';
}

/** Forgets the sign-in here and ends it at Supabase. */
async function forget(session: Session): Promise<void> {
  await clearLeaving();
  after(() => endSession(session.accessToken));
}

/** Where the person stands, from the database. */
async function nextStep(session: Session): Promise<DeletionStep> {
  const { has_account, blocked, ...account } = await getAccountDeletion(session.accessToken);
  if (blocked !== null) return { step: 'blocked', reason: blocked };
  if (has_account) return { step: 'confirm', account };
  // The code made, or found, a sign-in with nothing behind it. It goes too, as they asked.
  const erased = await deleteMyAccount(session.accessToken);
  if (erased.ok) await clearLeaving();
  else await forget(session);
  return { step: 'none' };
}

export async function sendDeletionCodeAction(input: unknown): Promise<SendDeletionCodeResult> {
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

/** The texted code: from here this page may delete the number's account, for ten minutes. */
export async function verifyDeletionCodeAction(input: unknown): Promise<VerifyDeletionCodeResult> {
  const parsed = PhoneCodeVerifyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_code' };
  try {
    const { phone, code } = parsed.data;
    const result = await checkCode(phone, code, false, await requestContext());
    if (!result.ok) return { ok: false, error: result.error };
    await writeLeaving(result.value);
    try {
      return { ok: true, next: await nextStep(result.value) };
    } catch (error) {
      await forget(result.value);
      throw error;
    }
  } catch (error) {
    report(error);
    return { ok: false, error: 'unavailable' };
  }
}

/** "Check again", once the order was served or the group left. */
export async function checkDeletionAction(): Promise<DeletionStepResult> {
  try {
    const session = await readLeaving();
    if (session === null) return { ok: true, next: { step: 'number' } };
    return { ok: true, next: await nextStep(session) };
  } catch (error) {
    if (signedOut(error)) return { ok: true, next: { step: 'number' } };
    report(error);
    return { ok: false };
  }
}

/** "Delete my account". */
export async function deleteAccountAction(): Promise<DeleteAccountActionResult> {
  try {
    const session = await readLeaving();
    if (session === null) return { ok: true, next: { step: 'number' } };
    const result = await deleteMyAccount(session.accessToken);
    if (!result.ok) {
      return {
        ok: true,
        next:
          result.error === 'sign_in_again'
            ? { step: 'number' }
            : { step: 'blocked', reason: result.error },
      };
    }
    await clearLeaving();
    // Signed in on this browser too: that session has nobody behind it any more.
    const here = await readSession();
    const userId = sessionClaims(session)?.userId;
    if (here !== null && userId !== undefined && sessionClaims(here)?.userId === userId) {
      await clearSession();
    }
    return { ok: true, next: { step: 'done' } };
  } catch (error) {
    if (signedOut(error)) return { ok: true, next: { step: 'number' } };
    report(error);
    return { ok: false };
  }
}

/** "Keep my account": ends the sign-in that was only for this. */
export async function keepAccountAction(): Promise<void> {
  try {
    const session = await readLeaving();
    if (session !== null) await forget(session);
  } catch (error) {
    report(error);
  }
}
