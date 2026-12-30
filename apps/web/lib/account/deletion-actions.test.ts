/** @vitest-environment node */
import type { AccountDeletion } from '@tekmadev/abar-shared/schemas';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { DINER_PHONE, fakeSession } from '@/test/auth-fixture';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));

const mocks = vi.hoisted(() => ({
  sendCode: vi.fn(),
  checkCode: vi.fn(),
  endSession: vi.fn(),
  readSession: vi.fn(),
  clearSession: vi.fn(),
  readLeaving: vi.fn(),
  writeLeaving: vi.fn(),
  clearLeaving: vi.fn(),
  getAccountDeletion: vi.fn(),
  deleteMyAccount: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/auth/codes', () => ({
  sendCode: mocks.sendCode,
  checkCode: mocks.checkCode,
  createCodeLimiters: () => ({}),
}));
vi.mock('@/lib/auth/gotrue', () => ({ endSession: mocks.endSession }));
vi.mock('@/lib/auth/server', () => ({
  readSession: mocks.readSession,
  clearSession: mocks.clearSession,
}));
vi.mock('./leaving', () => ({
  readLeaving: mocks.readLeaving,
  writeLeaving: mocks.writeLeaving,
  clearLeaving: mocks.clearLeaving,
}));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
  getAccountDeletion: mocks.getAccountDeletion,
  deleteMyAccount: mocks.deleteMyAccount,
}));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => ({ VERCEL: false }) }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const {
  checkDeletionAction,
  deleteAccountAction,
  keepAccountAction,
  sendDeletionCodeAction,
  verifyDeletionCodeAction,
} = await import('./deletion-actions');

const session = fakeSession();
const account: AccountDeletion = {
  has_account: true,
  blocked: null,
  rewards: 2,
  restaurants_with_points: 1,
};
const code = { phone: DINER_PHONE, code: '123456' };
const ANOTHER = '9c1d2e3f-4a5b-4c6d-8e7f-8091a2b3c4d5';
const runScheduled = () => Promise.all(scheduled.map((task) => task()));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.reportServerError.mockResolvedValue(undefined);
  scheduled.length = 0;
  mocks.checkCode.mockResolvedValue({ ok: true, value: session });
  mocks.readLeaving.mockResolvedValue(session);
  mocks.readSession.mockResolvedValue(null);
  mocks.getAccountDeletion.mockResolvedValue(account);
  mocks.deleteMyAccount.mockResolvedValue({ ok: true });
});

describe('sendDeletionCodeAction', () => {
  it('texts a sign-in code, with what the check against robots gave', async () => {
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    expect(await sendDeletionCodeAction({ phone: DINER_PHONE, robotToken: 'token' })).toEqual({
      ok: true,
    });
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, null, expect.anything(), 'token');
  });

  it('refuses what is not a number, and passes on why no code went out', async () => {
    expect(await sendDeletionCodeAction({ phone: '555' })).toEqual({
      ok: false,
      error: 'invalid_phone',
    });
    expect(mocks.sendCode).not.toHaveBeenCalled();
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'robot_check' });
    expect(await sendDeletionCodeAction({ phone: DINER_PHONE })).toEqual({
      ok: false,
      error: 'robot_check',
    });
  });

  it('never throws to the browser', async () => {
    mocks.sendCode.mockRejectedValue(new Error('down'));
    expect(await sendDeletionCodeAction({ phone: DINER_PHONE })).toEqual({
      ok: false,
      error: 'unavailable',
    });
    await runScheduled();
    expect(mocks.reportServerError).toHaveBeenCalledOnce();
  });
});

describe('verifyDeletionCodeAction', () => {
  it('keeps the sign-in for this page alone, and says what would be lost', async () => {
    expect(await verifyDeletionCodeAction(code)).toEqual({
      ok: true,
      next: { step: 'confirm', account: { rewards: 2, restaurants_with_points: 1 } },
    });
    expect(mocks.writeLeaving).toHaveBeenCalledWith(session);
    expect(mocks.deleteMyAccount).not.toHaveBeenCalled();
  });

  it('gives no sign-in for a wrong code', async () => {
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    expect(await verifyDeletionCodeAction(code)).toEqual({ ok: false, error: 'invalid_code' });
    expect(await verifyDeletionCodeAction({ ...code, code: '12' })).toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.writeLeaving).not.toHaveBeenCalled();
  });

  it('says what is in the way, also for somebody who is no guest', async () => {
    mocks.getAccountDeletion.mockResolvedValue({
      ...account,
      has_account: false,
      blocked: 'restaurant',
    });
    expect(await verifyDeletionCodeAction(code)).toEqual({
      ok: true,
      next: { step: 'blocked', reason: 'restaurant' },
    });
    expect(mocks.deleteMyAccount).not.toHaveBeenCalled();
  });

  it('leaves no empty sign-in behind for a number without an account', async () => {
    mocks.getAccountDeletion.mockResolvedValue({ ...account, has_account: false });
    expect(await verifyDeletionCodeAction(code)).toEqual({ ok: true, next: { step: 'none' } });
    expect(mocks.deleteMyAccount).toHaveBeenCalledWith(session.accessToken);
    expect(mocks.clearLeaving).toHaveBeenCalled();
  });

  it('forgets the sign-in when the database does not answer', async () => {
    mocks.getAccountDeletion.mockRejectedValue(new UserApiError('unavailable', 'down'));
    expect(await verifyDeletionCodeAction(code)).toEqual({ ok: false, error: 'unavailable' });
    await runScheduled();
    expect(mocks.clearLeaving).toHaveBeenCalled();
    expect(mocks.endSession).toHaveBeenCalledWith(session.accessToken);
    expect(mocks.reportServerError).toHaveBeenCalledOnce();
  });
});

describe('checkDeletionAction', () => {
  it('looks again with the same sign-in', async () => {
    mocks.getAccountDeletion.mockResolvedValue({ ...account, blocked: 'order_open' });
    expect(await checkDeletionAction()).toEqual({
      ok: true,
      next: { step: 'blocked', reason: 'order_open' },
    });
  });

  it('asks for the number again once the sign-in is gone', async () => {
    mocks.readLeaving.mockResolvedValue(null);
    expect(await checkDeletionAction()).toEqual({ ok: true, next: { step: 'number' } });
    mocks.readLeaving.mockResolvedValue(session);
    mocks.getAccountDeletion.mockRejectedValue(new UserApiError('signed_out', 'gone'));
    expect(await checkDeletionAction()).toEqual({ ok: true, next: { step: 'number' } });
    expect(scheduled).toHaveLength(0);
  });
});

describe('deleteAccountAction', () => {
  it('deletes the account of the code, and leaves another one signed in here alone', async () => {
    mocks.readSession.mockResolvedValue(fakeSession({ sub: ANOTHER }));
    expect(await deleteAccountAction()).toEqual({ ok: true, next: { step: 'done' } });
    expect(mocks.deleteMyAccount).toHaveBeenCalledWith(session.accessToken);
    expect(mocks.clearLeaving).toHaveBeenCalled();
    expect(mocks.clearSession).not.toHaveBeenCalled();
  });

  it('signs it out here too', async () => {
    mocks.readSession.mockResolvedValue(fakeSession());
    await deleteAccountAction();
    expect(mocks.clearSession).toHaveBeenCalledOnce();
  });

  it('never acts on the session of this browser without a code', async () => {
    mocks.readLeaving.mockResolvedValue(null);
    mocks.readSession.mockResolvedValue(fakeSession());
    expect(await deleteAccountAction()).toEqual({ ok: true, next: { step: 'number' } });
    expect(mocks.deleteMyAccount).not.toHaveBeenCalled();
  });

  it('goes where the database sends it when it refuses', async () => {
    mocks.deleteMyAccount.mockResolvedValue({ ok: false, error: 'sign_in_again' });
    expect(await deleteAccountAction()).toEqual({ ok: true, next: { step: 'number' } });
    mocks.deleteMyAccount.mockResolvedValue({ ok: false, error: 'order_open' });
    expect(await deleteAccountAction()).toEqual({
      ok: true,
      next: { step: 'blocked', reason: 'order_open' },
    });
    expect(mocks.clearLeaving).not.toHaveBeenCalled();
  });

  it('can be tried again when the database does not answer', async () => {
    mocks.deleteMyAccount.mockRejectedValue(new UserApiError('unavailable', 'down'));
    expect(await deleteAccountAction()).toEqual({ ok: false });
    expect(mocks.clearLeaving).not.toHaveBeenCalled();
    await runScheduled();
    expect(mocks.reportServerError).toHaveBeenCalledOnce();
  });
});

describe('keepAccountAction', () => {
  it('ends the sign-in and deletes nothing', async () => {
    await keepAccountAction();
    await runScheduled();
    expect(mocks.clearLeaving).toHaveBeenCalled();
    expect(mocks.endSession).toHaveBeenCalledWith(session.accessToken);
    expect(mocks.deleteMyAccount).not.toHaveBeenCalled();
  });
});
