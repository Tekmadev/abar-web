/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserApiError } from '@/lib/auth/user-api';
import { fakeOrder } from '@/test/order-fixture';
import { fakeBoard, fakeManagedRestaurant, PAIRING_CODE } from '@/test/orders-board-fixture';

import {
  completeDevicePairing,
  getManagedRestaurants,
  getOrdersBoard,
  leaveOrdersScreen,
  setOrderStatus,
  startDevicePairing,
} from './api';

vi.mock('server-only', () => ({}));
const env = vi.hoisted(() => ({
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
}));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
};

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  return {
    url: typeof url === 'string' ? url : url instanceof URL ? url.href : (url?.url ?? ''),
    authorization: new Headers(init?.headers).get('authorization'),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error instanceof UserApiError ? error.failure : 'not a UserApiError';
  }
  return 'resolved';
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('the Orders screen database calls', () => {
  it('lists the restaurants the person runs, as the person', async () => {
    respond([fakeManagedRestaurant()]);
    await expect(getManagedRestaurants('owner-token')).resolves.toEqual([fakeManagedRestaurant()]);
    expect(lastCall()).toMatchObject({
      url: 'http://127.0.0.1:3199/rest/v1/rpc/get_managed_restaurants',
      authorization: 'Bearer owner-token',
      body: {},
    });
  });

  it('starts a pairing with the restaurant and the screen name, and checks the code', async () => {
    respond(PAIRING_CODE);
    await expect(
      startDevicePairing('owner-token', fakeManagedRestaurant().id, 'Kitchen'),
    ).resolves.toBe(PAIRING_CODE);
    expect(lastCall().body).toEqual({
      p_restaurant_id: fakeManagedRestaurant().id,
      p_label: 'Kitchen',
    });

    respond('not-a-code');
    await expect(
      startDevicePairing('owner-token', fakeManagedRestaurant().id, 'Kitchen'),
    ).rejects.toThrow();
  });

  it('completes a pairing as the new screen session', async () => {
    const device = {
      id: fakeBoard().device.id,
      label: 'Kitchen',
      restaurant_id: fakeBoard().restaurant.id,
    };
    respond({ ok: true, device });
    await expect(completeDevicePairing('screen-token', PAIRING_CODE)).resolves.toEqual({
      ok: true,
      device,
    });
    expect(lastCall()).toMatchObject({
      authorization: 'Bearer screen-token',
      body: { p_code: PAIRING_CODE },
    });

    respond({ ok: false, error: 'expired' });
    await expect(completeDevicePairing('screen-token', PAIRING_CODE)).resolves.toEqual({
      ok: false,
      error: 'expired',
    });
  });

  it('reads the board, or null for a screen that was signed out', async () => {
    respond(fakeBoard());
    await expect(getOrdersBoard('screen-token')).resolves.toEqual(fakeBoard());
    respond(null);
    await expect(getOrdersBoard('screen-token')).resolves.toBeNull();
  });

  it('refuses a board that does not match the schema', async () => {
    respond({ ...fakeBoard(), active: 'nope' });
    await expect(getOrdersBoard('screen-token')).rejects.toThrow();
  });

  it('sends a step with the status the screen showed, and a reason only when given', async () => {
    const order = fakeOrder({ status: 'accepted' });
    respond({ ok: true, order });
    await expect(
      setOrderStatus('screen-token', { orderId: order.id, from: 'new', to: 'accepted' }),
    ).resolves.toEqual({ ok: true, order });
    expect(lastCall().body).toEqual({
      p_order_id: order.id,
      p_from: 'new',
      p_to: 'accepted',
      p_reason: null,
    });

    respond({ ok: false, error: 'changed', order });
    await setOrderStatus('screen-token', {
      orderId: order.id,
      from: 'accepted',
      to: 'cancelled',
      reason: 'Sold out',
    });
    expect(lastCall().body).toMatchObject({ p_to: 'cancelled', p_reason: 'Sold out' });
  });

  it('signs the screen out', async () => {
    respond(true);
    await expect(leaveOrdersScreen('screen-token')).resolves.toBe(true);
  });

  it('treats a refused caller as signed out', async () => {
    respond({ code: '42501', message: 'not allowed' }, 403);
    await expect(failureOf(getOrdersBoard('screen-token'))).resolves.toBe('signed_out');
    respond({ message: 'JWT expired' }, 401);
    await expect(failureOf(getManagedRestaurants('owner-token'))).resolves.toBe('signed_out');
  });
});
