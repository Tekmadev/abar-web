/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeOrder } from '@/test/order-fixture';

import { placeOrderAction } from './actions';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));
let requestHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders) }));

const mocks = vi.hoisted(() => ({
  currentSession: vi.fn(),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
  placeOrder: vi.fn(),
  startAnonymousSession: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
  env: {
    ABAR_GOOGLE_SIGN_IN: false,
    ABAR_AUTH_FORWARD_IP: false,
    SUPABASE_SECRET_KEY: undefined,
    VERCEL: true,
  },
}));
vi.mock('@/lib/auth/server', () => ({
  currentSession: mocks.currentSession,
  writeSession: mocks.writeSession,
  clearSession: mocks.clearSession,
}));
vi.mock('@/lib/auth/user-api', async (original) => ({
  ...(await original<typeof UserApi>()),
  placeOrder: mocks.placeOrder,
}));
vi.mock('./anonymous', () => ({
  createAnonymousLimiter: () => ({ take: () => true }),
  startAnonymousSession: mocks.startAnonymousSession,
}));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => mocks.env }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const order = {
  restaurantSlug: 'bella-casa',
  tableId: null,
  tableLabel: '12',
  channel: 'web',
  lines: [
    {
      itemId: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d',
      variantId: null,
      optionIds: [],
      quantity: 2,
    },
  ],
  notes: 'No onions',
  idempotencyKey: '8b9c0d1e-2f3a-4b4c-8d5e-6f7a8b9c0d1e',
};

beforeEach(() => {
  vi.clearAllMocks();
  scheduled.length = 0;
  requestHeaders = new Headers({ 'x-real-ip': '203.0.113.7' });
  mocks.currentSession.mockResolvedValue(null);
});

describe('placing an order from the web', () => {
  it('orders as the signed-in diner', async () => {
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(session);
    mocks.placeOrder.mockResolvedValue({ ok: true, replayed: false, order: fakeOrder() });
    await expect(placeOrderAction(order)).resolves.toEqual({ ok: true, orderId: fakeOrder().id });
    expect(mocks.placeOrder).toHaveBeenCalledWith(session.accessToken, order);
    expect(mocks.startAnonymousSession).not.toHaveBeenCalled();
  });

  it('starts and saves an anonymous session for a diner who is not signed in', async () => {
    const anonymous = fakeSession({ phone: '', is_anonymous: true });
    mocks.startAnonymousSession.mockResolvedValue({ ok: true, value: anonymous });
    mocks.placeOrder.mockResolvedValue({ ok: true, replayed: false, order: fakeOrder() });
    await expect(placeOrderAction(order)).resolves.toMatchObject({ ok: true });
    expect(mocks.startAnonymousSession).toHaveBeenCalledWith(
      expect.objectContaining({ ip: '203.0.113.7' }),
    );
    expect(mocks.writeSession).toHaveBeenCalledWith(anonymous);
    expect(mocks.placeOrder).toHaveBeenCalledWith(anonymous.accessToken, order);
  });

  it('passes on what the database found to fix', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    const issues = [
      { line: -1, code: 'table_not_found' },
      { line: 0, code: 'item_sold_out', until: '2026-12-17T05:00:00Z' },
    ];
    mocks.placeOrder.mockResolvedValue({ ok: false, issues });
    await expect(placeOrderAction(order)).resolves.toEqual({ ok: false, issues });
  });

  it('refuses a malformed order, or one for another channel, without asking anyone', async () => {
    await expect(placeOrderAction({ ...order, lines: [] })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    await expect(placeOrderAction({ ...order, channel: 'app' })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    await expect(placeOrderAction({ ...order, price: 1 })).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(mocks.placeOrder).not.toHaveBeenCalled();
  });

  it('orders with a new anonymous session when the saved one is refused', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    const anonymous = fakeSession({ phone: '', is_anonymous: true });
    mocks.startAnonymousSession.mockResolvedValue({ ok: true, value: anonymous });
    mocks.placeOrder
      .mockRejectedValueOnce(new UserApiError('signed_out', 'gone'))
      .mockResolvedValueOnce({ ok: true, replayed: false, order: fakeOrder() });
    await expect(placeOrderAction(order)).resolves.toMatchObject({ ok: true });
    expect(mocks.clearSession).toHaveBeenCalled();
    expect(mocks.placeOrder).toHaveBeenLastCalledWith(anonymous.accessToken, order);
  });

  it('says so when anonymous sign-in is limited or down', async () => {
    mocks.startAnonymousSession.mockResolvedValue({ ok: false, error: 'too_many_attempts' });
    await expect(placeOrderAction(order)).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    mocks.startAnonymousSession.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expect(placeOrderAction(order)).resolves.toEqual({ ok: false, error: 'unavailable' });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
    expect(mocks.placeOrder).not.toHaveBeenCalled();
  });

  it('never throws, and reports what went wrong', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    mocks.placeOrder.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(placeOrderAction(order)).resolves.toEqual({ ok: false, error: 'unavailable' });
    mocks.placeOrder.mockRejectedValue(new UserApiError('refused', 'Unknown key'));
    await expect(placeOrderAction(order)).resolves.toEqual({ ok: false, error: 'invalid' });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(2);
  });
});
