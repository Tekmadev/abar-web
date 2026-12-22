/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { DINER_PHONE, fakeSession } from '@/test/auth-fixture';
import { fakeBoardGroup, GROUP_GUESTS } from '@/test/board-group-fixture';
import { fakeOrder } from '@/test/order-fixture';
import { fakeBoard, fakeManagedRestaurant, PAIRING_CODE } from '@/test/orders-board-fixture';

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
  signInAnonymously: vi.fn(),
  endSession: vi.fn(),
  currentSession: vi.fn(),
  readSession: vi.fn(),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
  getManagedRestaurants: vi.fn(),
  startDevicePairing: vi.fn(),
  completeDevicePairing: vi.fn(),
  getOrdersBoard: vi.fn(),
  setOrderStatus: vi.fn(),
  setGroupMemberPaid: vi.fn(),
  closeGroup: vi.fn(),
  leaveOrdersScreen: vi.fn(),
  readDevice: vi.fn(),
  writeDevice: vi.fn(),
  clearDevice: vi.fn(),
  currentDevice: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
  sendOrderAlert: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/auth/codes', () => ({
  sendCode: mocks.sendCode,
  checkCode: mocks.checkCode,
  createCodeLimiters: () => ({}),
  authCallOptions: () => ({}),
}));
vi.mock('@/lib/auth/gotrue', () => ({
  signInAnonymously: mocks.signInAnonymously,
  endSession: mocks.endSession,
}));
vi.mock('@/lib/auth/server', () => ({
  currentSession: mocks.currentSession,
  readSession: mocks.readSession,
  writeSession: mocks.writeSession,
  clearSession: mocks.clearSession,
}));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/env/auth', () => ({
  readAuthEnv: () => ({ ABAR_GOOGLE_SIGN_IN: false, ABAR_AUTH_FORWARD_IP: false, VERCEL: false }),
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/push/order-alerts', () => ({ sendOrderAlert: mocks.sendOrderAlert }));
vi.mock('./api', () => ({
  getManagedRestaurants: mocks.getManagedRestaurants,
  startDevicePairing: mocks.startDevicePairing,
  completeDevicePairing: mocks.completeDevicePairing,
  getOrdersBoard: mocks.getOrdersBoard,
  setOrderStatus: mocks.setOrderStatus,
  setGroupMemberPaid: mocks.setGroupMemberPaid,
  closeGroup: mocks.closeGroup,
  leaveOrdersScreen: mocks.leaveOrdersScreen,
}));
vi.mock('./server', () => ({
  readDevice: mocks.readDevice,
  writeDevice: mocks.writeDevice,
  clearDevice: mocks.clearDevice,
  currentDevice: mocks.currentDevice,
}));

const {
  closeGroupAction,
  forgetScreenAction,
  leaveScreenAction,
  loadBoardAction,
  pairDeviceAction,
  realtimeTokenAction,
  sendOwnerCodeAction,
  setGroupMemberPaidAction,
  setOrderStatusAction,
  signOutOwnerAction,
  verifyOwnerCodeAction,
} = await import('./actions');

const OWNER = fakeSession({ sub: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f' });
const SCREEN = fakeSession({ is_anonymous: true, phone: '' });
const RESTAURANT = fakeManagedRestaurant();

async function runScheduled() {
  for (const task of scheduled.splice(0)) await task();
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.reportServerError.mockImplementation(() => Promise.resolve());
  scheduled.length = 0;
});

describe('signing an owner in on the screen', () => {
  it('texts a code to a valid number only', async () => {
    await expect(sendOwnerCodeAction({ phone: '416' })).resolves.toEqual({
      ok: false,
      error: 'invalid_phone',
    });
    mocks.sendCode.mockResolvedValue({ ok: true });
    await expect(
      sendOwnerCodeAction({ phone: DINER_PHONE, robotToken: 'a-token' }),
    ).resolves.toEqual({ ok: true });
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, null, expect.anything(), 'a-token');
  });

  it('says why a code was not sent', async () => {
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'too_many_attempts' });
    await expect(sendOwnerCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    mocks.sendCode.mockRejectedValue(new Error('down'));
    await expect(sendOwnerCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    await runScheduled();
    expect(mocks.reportServerError).toHaveBeenCalled();
  });

  it('signs in with the code and lists the restaurants the person runs', async () => {
    mocks.checkCode.mockResolvedValue({ ok: true, value: OWNER });
    mocks.getManagedRestaurants.mockResolvedValue([RESTAURANT]);
    await expect(verifyOwnerCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: true,
      signedInAs: '+1 (416) 555-0123',
      restaurants: [RESTAURANT],
    });
    expect(mocks.writeSession).toHaveBeenCalledWith(OWNER);
  });

  it('refuses a wrong code without signing in', async () => {
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verifyOwnerCodeAction({ phone: DINER_PHONE, code: '000000' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.writeSession).not.toHaveBeenCalled();
  });

  it('ends the person’s sign-in for "Use another account"', async () => {
    mocks.readSession.mockResolvedValue(OWNER);
    await signOutOwnerAction();
    expect(mocks.clearSession).toHaveBeenCalled();
    expect(mocks.endSession).toHaveBeenCalledWith(OWNER.accessToken);
  });
});

describe('"Use this device as the Orders screen"', () => {
  const input = { restaurantId: RESTAURANT.id, label: ' Kitchen ' };

  it('checks what it is given', async () => {
    await expect(pairDeviceAction({ restaurantId: 'nope', label: 'Kitchen' })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    await expect(pairDeviceAction({ restaurantId: RESTAURANT.id, label: ' ' })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    await expect(
      pairDeviceAction({ restaurantId: RESTAURANT.id, label: 'x'.repeat(61) }),
    ).resolves.toEqual({ ok: false, error: 'invalid' });
  });

  it('needs a signed-in person, not an anonymous session', async () => {
    mocks.currentSession.mockResolvedValue(null);
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: false, error: 'signed_out' });
    mocks.currentSession.mockResolvedValue(fakeSession({ is_anonymous: true }));
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: false, error: 'signed_out' });
    expect(mocks.startDevicePairing).not.toHaveBeenCalled();
  });

  it('says so when the person does not run that restaurant', async () => {
    mocks.currentSession.mockResolvedValue(OWNER);
    mocks.startDevicePairing.mockRejectedValue(new UserApiError('signed_out', 'refused'));
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: false, error: 'not_allowed' });
    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });

  it('makes a new session the screen, and ends the owner’s sign-in on this device', async () => {
    mocks.currentSession.mockResolvedValue(OWNER);
    mocks.startDevicePairing.mockResolvedValue(PAIRING_CODE);
    mocks.signInAnonymously.mockResolvedValue({ ok: true, value: SCREEN });
    mocks.completeDevicePairing.mockResolvedValue({
      ok: true,
      device: { id: fakeBoard().device.id, label: 'Kitchen', restaurant_id: RESTAURANT.id },
    });
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.startDevicePairing).toHaveBeenCalledWith(
      OWNER.accessToken,
      RESTAURANT.id,
      'Kitchen',
    );
    expect(mocks.completeDevicePairing).toHaveBeenCalledWith(SCREEN.accessToken, PAIRING_CODE);
    expect(mocks.writeDevice).toHaveBeenCalledWith(SCREEN);
    expect(mocks.clearSession).toHaveBeenCalled();
    await runScheduled();
    expect(mocks.endSession).toHaveBeenCalledWith(OWNER.accessToken);
  });

  it('keeps the owner signed in, and drops the new session, when pairing fails', async () => {
    mocks.currentSession.mockResolvedValue(OWNER);
    mocks.startDevicePairing.mockResolvedValue(PAIRING_CODE);
    mocks.signInAnonymously.mockResolvedValue({ ok: true, value: SCREEN });
    mocks.completeDevicePairing.mockResolvedValue({ ok: false, error: 'expired' });
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(mocks.writeDevice).not.toHaveBeenCalled();
    expect(mocks.clearSession).not.toHaveBeenCalled();
    await runScheduled();
    expect(mocks.endSession).toHaveBeenCalledWith(SCREEN.accessToken);
    expect(mocks.endSession).not.toHaveBeenCalledWith(OWNER.accessToken);
  });

  it('says it is unavailable when no screen session can be made', async () => {
    mocks.currentSession.mockResolvedValue(OWNER);
    mocks.startDevicePairing.mockResolvedValue(PAIRING_CODE);
    mocks.signInAnonymously.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expect(pairDeviceAction(input)).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(mocks.completeDevicePairing).not.toHaveBeenCalled();
  });
});

describe('the board', () => {
  it('is read as the screen', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    mocks.getOrdersBoard.mockResolvedValue(fakeBoard());
    await expect(loadBoardAction()).resolves.toEqual({ ok: true, board: fakeBoard() });
    expect(mocks.getOrdersBoard).toHaveBeenCalledWith(SCREEN.accessToken);
  });

  it('says signed out with no screen session, a refused one, or an ended screen', async () => {
    mocks.currentDevice.mockResolvedValue(null);
    await expect(loadBoardAction()).resolves.toEqual({ ok: false, error: 'signed_out' });
    mocks.currentDevice.mockResolvedValue(SCREEN);
    mocks.getOrdersBoard.mockResolvedValue(null);
    await expect(loadBoardAction()).resolves.toEqual({ ok: false, error: 'signed_out' });
    mocks.getOrdersBoard.mockRejectedValue(new UserApiError('signed_out', 'refused'));
    await expect(loadBoardAction()).resolves.toEqual({ ok: false, error: 'signed_out' });
  });

  it('does not report a dropped network, and reports anything else', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    mocks.getOrdersBoard.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(loadBoardAction()).resolves.toEqual({ ok: false, error: 'unavailable' });
    await runScheduled();
    expect(mocks.reportServerError).not.toHaveBeenCalled();

    mocks.getOrdersBoard.mockRejectedValue(new Error('bad answer'));
    await expect(loadBoardAction()).resolves.toEqual({ ok: false, error: 'unavailable' });
    await runScheduled();
    expect(mocks.reportServerError).toHaveBeenCalled();
  });
});

describe('moving an order', () => {
  const order = fakeOrder();

  it('checks the step it is given', async () => {
    await expect(setOrderStatusAction({ orderId: order.id, from: 'new' })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    await expect(
      setOrderStatusAction({
        orderId: order.id,
        from: 'new',
        to: 'cancelled',
        reason: 'x'.repeat(201),
      }),
    ).resolves.toEqual({ ok: false, error: 'invalid' });
    expect(mocks.setOrderStatus).not.toHaveBeenCalled();
  });

  it('sends it as the screen and gives back what the database said', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    const moved = fakeOrder({ status: 'accepted' });
    mocks.setOrderStatus.mockResolvedValue({ ok: true, order: moved });
    await expect(
      setOrderStatusAction({ orderId: order.id, from: 'new', to: 'accepted' }),
    ).resolves.toEqual({ ok: true, order: moved });
    expect(mocks.setOrderStatus).toHaveBeenCalledWith(SCREEN.accessToken, {
      orderId: order.id,
      from: 'new',
      to: 'accepted',
    });

    mocks.setOrderStatus.mockResolvedValue({ ok: false, error: 'changed', order: moved });
    await expect(
      setOrderStatusAction({ orderId: order.id, from: 'new', to: 'accepted' }),
    ).resolves.toEqual({ ok: false, error: 'changed', order: moved });
  });

  it('tells the guest once the screen has its answer, and only when the order moved', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    const moved = fakeOrder({ status: 'ready' });
    mocks.setOrderStatus.mockResolvedValue({ ok: true, order: moved });
    await setOrderStatusAction({ orderId: order.id, from: 'accepted', to: 'ready' });
    expect(mocks.sendOrderAlert).not.toHaveBeenCalled();
    await runScheduled();
    expect(mocks.sendOrderAlert).toHaveBeenCalledExactlyOnceWith(moved.id, 'ready');

    mocks.setOrderStatus.mockResolvedValue({ ok: false, error: 'changed', order: moved });
    await setOrderStatusAction({ orderId: order.id, from: 'accepted', to: 'ready' });
    await runScheduled();
    expect(mocks.sendOrderAlert).toHaveBeenCalledOnce();
  });

  it('says signed out without a screen session', async () => {
    mocks.currentDevice.mockResolvedValue(null);
    await expect(
      setOrderStatusAction({ orderId: order.id, from: 'new', to: 'accepted' }),
    ).resolves.toEqual({ ok: false, error: 'signed_out' });
  });
});

describe('a group’s bill', () => {
  const group = fakeBoardGroup();
  const tick = { groupId: group.id, memberId: GROUP_GUESTS.maya, cents: 2400 };

  it('checks what it is given', async () => {
    for (const wrong of [
      { ...tick, cents: 0 },
      { ...tick, cents: 24.5 },
      { ...tick, memberId: 'maya' },
      { groupId: tick.groupId, memberId: tick.memberId },
      null,
    ]) {
      await expect(setGroupMemberPaidAction(wrong)).resolves.toEqual({
        ok: false,
        error: 'invalid',
      });
    }
    await expect(closeGroupAction('12')).resolves.toEqual({ ok: false, error: 'invalid' });
    expect(mocks.setGroupMemberPaid).not.toHaveBeenCalled();
    expect(mocks.closeGroup).not.toHaveBeenCalled();
  });

  it('ticks and closes as the screen, and gives back what the database said', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    mocks.setGroupMemberPaid.mockResolvedValue({ ok: true, group });
    await expect(setGroupMemberPaidAction(tick)).resolves.toEqual({ ok: true, group });
    expect(mocks.setGroupMemberPaid).toHaveBeenCalledWith(SCREEN.accessToken, tick);
    mocks.closeGroup.mockResolvedValue({ ok: true });
    await expect(closeGroupAction(group.id)).resolves.toEqual({ ok: true });
    expect(mocks.closeGroup).toHaveBeenCalledWith(SCREEN.accessToken, group.id);
  });

  it('says signed out without a screen session, and unavailable when the network drops', async () => {
    mocks.currentDevice.mockResolvedValue(null);
    await expect(closeGroupAction(group.id)).resolves.toEqual({ ok: false, error: 'signed_out' });
    mocks.currentDevice.mockResolvedValue(SCREEN);
    mocks.setGroupMemberPaid.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(setGroupMemberPaidAction(tick)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});

describe('Realtime and leaving', () => {
  it('gives the page a token good for at least five more minutes', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    await expect(realtimeTokenAction()).resolves.toEqual({
      ok: true,
      token: SCREEN.accessToken,
      expiresAt: SCREEN.expiresAt,
    });
    expect(mocks.currentDevice).toHaveBeenCalledWith(300);
    mocks.currentDevice.mockResolvedValue(null);
    await expect(realtimeTokenAction()).resolves.toEqual({ ok: false, error: 'signed_out' });
  });

  it('never hands the refresh token to the page', async () => {
    mocks.currentDevice.mockResolvedValue(SCREEN);
    expect(JSON.stringify(await realtimeTokenAction())).not.toContain(SCREEN.refreshToken);
  });

  it('signs the screen out and forgets it here', async () => {
    mocks.readDevice.mockResolvedValue(SCREEN);
    mocks.leaveOrdersScreen.mockResolvedValue(true);
    await leaveScreenAction();
    expect(mocks.clearDevice).toHaveBeenCalled();
    expect(mocks.leaveOrdersScreen).toHaveBeenCalledWith(SCREEN.accessToken);
    await runScheduled();
    expect(mocks.endSession).toHaveBeenCalledWith(SCREEN.accessToken);
  });

  it('forgets a screen that was already signed out elsewhere, quietly', async () => {
    mocks.readDevice.mockResolvedValue(SCREEN);
    mocks.leaveOrdersScreen.mockRejectedValue(new UserApiError('signed_out', 'refused'));
    await leaveScreenAction();
    expect(mocks.clearDevice).toHaveBeenCalled();
    await runScheduled();
    expect(mocks.reportServerError).not.toHaveBeenCalled();

    await forgetScreenAction();
    expect(mocks.clearDevice).toHaveBeenCalledTimes(2);
  });
});
