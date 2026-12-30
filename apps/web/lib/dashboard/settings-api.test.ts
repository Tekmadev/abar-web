/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { FAKE_SCREEN, fakeSettings } from '@/test/settings-fixture';

import {
  deleteRestaurant,
  getRestaurantSettings,
  saveHalal,
  saveOrdering,
  setOrderAnyTime,
  setRestaurantPaused,
  signOutScreen,
} from './settings-api';

vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown, status = 200) => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
};
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const { id: ID } = fakeManagedRestaurant();
const DONE = { ok: true, settings: fakeSettings() };
const asked = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');
  return { url, body: init?.body };
};

describe("a restaurant's settings", () => {
  it('are read as the person signed in', async () => {
    respond(fakeSettings());
    await expect(getRestaurantSettings('token', ID)).resolves.toEqual(fakeSettings());
    expect(asked()).toEqual({
      url: 'http://127.0.0.1:3199/rest/v1/rpc/get_restaurant_settings',
      body: JSON.stringify({ p_restaurant_id: ID }),
    });
  });

  it('are changed one at a time', async () => {
    const link = 'https://order.example.test/bella';
    const changes: [string, () => Promise<unknown>, Record<string, unknown>][] = [
      [
        'save_ordering',
        () => saveOrdering('token', ID, { takes_orders: false, order_url: link }),
        { p_restaurant_id: ID, p_takes_orders: false, p_order_url: link },
      ],
      [
        'save_halal',
        () => saveHalal('token', ID, true, 'Example Halal Board'),
        { p_restaurant_id: ID, p_on: true, p_certified_by: 'Example Halal Board' },
      ],
      [
        'save_halal',
        () => saveHalal('token', ID, false, null),
        { p_restaurant_id: ID, p_on: false, p_certified_by: null },
      ],
      [
        'set_restaurant_paused',
        () => setRestaurantPaused('token', ID, true),
        { p_restaurant_id: ID, p_paused: true },
      ],
      [
        'set_order_any_time',
        () => setOrderAnyTime('token', ID, true),
        { p_restaurant_id: ID, p_on: true },
      ],
      [
        'sign_out_screen',
        () => signOutScreen('token', FAKE_SCREEN.id),
        { p_device_id: FAKE_SCREEN.id },
      ],
    ];
    for (const [name, run, body] of changes) {
      respond(DONE);
      await expect(run()).resolves.toEqual(DONE);
      expect(asked()).toEqual({
        url: `http://127.0.0.1:3199/rest/v1/rpc/${name}`,
        body: JSON.stringify(body),
      });
    }
  });

  it('end with the restaurant', async () => {
    respond({ ok: true });
    await expect(deleteRestaurant('token', ID, 'Bella Casa')).resolves.toEqual({ ok: true });
    expect(asked()).toEqual({
      url: 'http://127.0.0.1:3199/rest/v1/rpc/delete_restaurant',
      body: JSON.stringify({ p_restaurant_id: ID, p_name: 'Bella Casa' }),
    });
    respond({ ok: false, error: 'orders_open' });
    await expect(deleteRestaurant('token', ID, 'Bella Casa')).resolves.toEqual({
      ok: false,
      error: 'orders_open',
    });
  });

  it('are unavailable while the database does not have them, or answers something else', async () => {
    respond({ code: 'PGRST202', message: 'not found' }, 404);
    await expect(getRestaurantSettings('token', ID)).rejects.toMatchObject({
      failure: 'unavailable',
    });
    respond({ ok: true });
    await expect(setRestaurantPaused('token', ID, true)).rejects.toMatchObject({
      failure: 'unavailable',
    });
  });
});
