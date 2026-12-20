/** @vitest-environment node */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fakeNumbers } from '@/test/numbers-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { getRestaurantNumbers } from './numbers-api';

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

it("reads a restaurant's numbers as the person signed in", async () => {
  respond(fakeNumbers({ days: 30 }));
  await expect(getRestaurantNumbers('token', ID, 30)).resolves.toEqual(fakeNumbers({ days: 30 }));
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe('http://127.0.0.1:3199/rest/v1/rpc/get_restaurant_numbers');
  expect(init?.body).toBe(JSON.stringify({ p_restaurant_id: ID, p_days: 30 }));
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');
});

it('says when the database does not have them yet, or answers something else', async () => {
  respond({ code: 'PGRST202', message: 'not found' }, 404);
  await expect(getRestaurantNumbers('token', ID, 7)).rejects.toMatchObject({
    failure: 'unavailable',
  });
  respond({ ...fakeNumbers(), now: null });
  await expect(getRestaurantNumbers('token', ID, 7)).rejects.toMatchObject({
    failure: 'unavailable',
  });
});
