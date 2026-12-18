/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { ANA, fakeRedeemScreen, fakeStaffReward } from '@/test/redeem-fixture';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));
const mocks = vi.hoisted(() => ({
  getRedeemScreen: vi.fn(),
  unlockRedeem: vi.fn(),
  lockRedeem: vi.fn(),
  checkReward: vi.fn(),
  redeemReward: vi.fn(),
  currentDevice: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
}));
vi.mock('./api', () => ({
  getRedeemScreen: mocks.getRedeemScreen,
  unlockRedeem: mocks.unlockRedeem,
  lockRedeem: mocks.lockRedeem,
  checkReward: mocks.checkReward,
  redeemReward: mocks.redeemReward,
}));
vi.mock('@/lib/orders-screen/server', () => ({ currentDevice: mocks.currentDevice }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const {
  checkRewardAction,
  loadRedeemScreenAction,
  lockRedeemAction,
  redeemRewardAction,
  unlockRedeemAction,
} = await import('./actions');

const SCREEN = fakeSession({ is_anonymous: true, phone: '' });

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.currentDevice.mockResolvedValue(SCREEN);
  scheduled.length = 0;
});

describe('staff redeem actions', () => {
  it('does nothing in a browser that is not an Orders screen', async () => {
    mocks.currentDevice.mockResolvedValue(null);
    const signedOut = { ok: false, error: 'signed_out' };
    await expect(loadRedeemScreenAction()).resolves.toEqual(signedOut);
    await expect(unlockRedeemAction('4827')).resolves.toEqual(signedOut);
    await expect(checkRewardAction('K7M4XP')).resolves.toEqual(signedOut);
    await expect(redeemRewardAction({ code: 'K7M4XP', minSpendConfirmed: false })).resolves.toEqual(
      signedOut,
    );
    expect(mocks.unlockRedeem).not.toHaveBeenCalled();
    expect(mocks.redeemReward).not.toHaveBeenCalled();
  });

  it('gives the screen again, or says it is signed out', async () => {
    mocks.getRedeemScreen.mockResolvedValueOnce(fakeRedeemScreen({ staff: ANA }));
    await expect(loadRedeemScreenAction()).resolves.toMatchObject({
      ok: true,
      screen: { staff: ANA },
    });
    mocks.getRedeemScreen.mockResolvedValueOnce(null);
    await expect(loadRedeemScreenAction()).resolves.toEqual({ ok: false, error: 'signed_out' });
  });

  it('asks the database about a PIN only when it can be one', async () => {
    for (const pin of ['', '482', '4827193', '48a7', 4827, null]) {
      await expect(unlockRedeemAction(pin)).resolves.toEqual({ ok: false, error: 'invalid' });
    }
    expect(mocks.unlockRedeem).not.toHaveBeenCalled();
    mocks.unlockRedeem.mockResolvedValue({ ok: false, error: 'invalid_pin', tries_left: 4 });
    await expect(unlockRedeemAction('4827')).resolves.toMatchObject({ tries_left: 4 });
    expect(mocks.unlockRedeem).toHaveBeenCalledExactlyOnceWith(SCREEN.accessToken, '4827');
  });

  it('reads a code in any case, with or without its dash', async () => {
    mocks.checkReward.mockResolvedValue({ ok: true, reward: fakeStaffReward() });
    await expect(checkRewardAction('k7m-4xp')).resolves.toMatchObject({ ok: true });
    expect(mocks.checkReward).toHaveBeenCalledExactlyOnceWith(SCREEN.accessToken, 'K7M4XP');
    await expect(checkRewardAction('K7M4X')).resolves.toEqual({ ok: false, error: 'invalid' });
  });

  it('redeems only with a code and an answer about the bill', async () => {
    mocks.redeemReward.mockResolvedValue({ ok: false, error: 'locked' });
    await expect(redeemRewardAction({ code: 'K7M4XP', minSpendConfirmed: true })).resolves.toEqual({
      ok: false,
      error: 'locked',
    });
    expect(mocks.redeemReward).toHaveBeenCalledExactlyOnceWith(SCREEN.accessToken, {
      code: 'K7M4XP',
      minSpendConfirmed: true,
    });
    await expect(redeemRewardAction({ minSpendConfirmed: true })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
  });

  it('answers when the network or the session fails, and reports only what is a fault', async () => {
    mocks.checkReward.mockRejectedValueOnce(new UserApiError('signed_out', 'gone'));
    await expect(checkRewardAction('K7M4XP')).resolves.toEqual({ ok: false, error: 'signed_out' });
    mocks.checkReward.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    await expect(checkRewardAction('K7M4XP')).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(scheduled).toHaveLength(0);
    mocks.checkReward.mockRejectedValueOnce(new Error('a fault'));
    await expect(checkRewardAction('K7M4XP')).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(scheduled).toHaveLength(1);
  });

  it('locks without ever throwing', async () => {
    mocks.lockRedeem.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(lockRedeemAction()).resolves.toBeUndefined();
  });
});
