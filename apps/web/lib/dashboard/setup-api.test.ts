/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { createRestaurant, getRestaurantSetup, saveRestaurantSetup } from './setup-api';

vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
};
function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  const address = new URL(url as string | URL);
  const headers = new Headers(init?.headers);
  return {
    method: init?.method,
    path: address.pathname,
    id: address.searchParams.get('id'),
    columns: address.searchParams.get('select')?.split(','),
    authorization: headers.get('authorization'),
    prefer: headers.get('prefer'),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const BELLA = fakeManagedRestaurant();
const SETUP = fakeSetupWithDetails();

describe("the setup pages' database calls", () => {
  it('makes a restaurant as the person signed in', async () => {
    const requestId = '3f2c1b0a-9d8e-4c7b-8a69-5f4e3d2c1b0a';
    respond({ ok: true, restaurant: BELLA });
    await expect(
      createRestaurant('token', { requestId, name: 'Bella Casa', timezone: 'America/Toronto' }),
    ).resolves.toEqual({ ok: true, restaurant: BELLA });
    expect(lastCall()).toMatchObject({
      method: 'POST',
      path: '/rest/v1/rpc/create_restaurant',
      authorization: 'Bearer token',
      body: { p_request_id: requestId, p_name: 'Bella Casa', p_timezone: 'America/Toronto' },
    });
  });

  it('reads one restaurant, by columns named one by one', async () => {
    respond([SETUP]);
    await expect(getRestaurantSetup('token', BELLA.id)).resolves.toEqual(SETUP);
    const call = lastCall();
    expect(call).toMatchObject({ path: '/rest/v1/restaurants', id: `eq.${BELLA.id}` });
    expect(call.columns).toContain('page_theme');
    expect(call.columns).not.toContain('*');
    respond([]);
    await expect(getRestaurantSetup('token', BELLA.id)).resolves.toBeNull();
  });

  it('saves only what changed, and says when nothing was theirs to change', async () => {
    respond([{ id: BELLA.id, slug: BELLA.slug }]);
    await expect(saveRestaurantSetup('token', BELLA.id, { city: 'Toronto' })).resolves.toBe(
      BELLA.slug,
    );
    expect(lastCall()).toMatchObject({
      method: 'PATCH',
      path: '/rest/v1/restaurants',
      id: `eq.${BELLA.id}`,
      prefer: 'return=representation',
      authorization: 'Bearer token',
      body: { city: 'Toronto' },
    });
    respond([]);
    await expect(saveRestaurantSetup('token', BELLA.id, { city: 'Toronto' })).resolves.toBeNull();
  });

  it('fails on an answer it does not know, and when the database does not have it yet', async () => {
    respond([{ ...SETUP, name: null }]);
    await expect(getRestaurantSetup('token', BELLA.id)).rejects.toThrow();
    respond({ code: 'PGRST202' }, 404);
    await expect(
      createRestaurant('token', {
        requestId: BELLA.id,
        name: 'Bella Casa',
        timezone: 'America/Toronto',
      }),
    ).rejects.toMatchObject({ failure: 'unavailable' });
  });
});
