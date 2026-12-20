/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeGift, fakeOpening, fakeTables } from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import * as api from './opening-api';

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
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const { id: ID } = fakeManagedRestaurant();
const [TABLE] = fakeTables('1');
const TABLE_ID = TABLE?.id ?? '';
const OPENING = fakeOpening({ tables: fakeTables('1') });
const { id: _id, ...GIFT } = fakeGift();

describe("the database calls of a restaurant's opening", () => {
  it('reads what there is', async () => {
    respond(OPENING);
    await expect(api.getOpening('token', ID)).resolves.toEqual(OPENING);
    respond({ ...OPENING, status: 'asleep' });
    await expect(api.getOpening('token', ID)).rejects.toMatchObject({ failure: 'unavailable' });
  });

  it.each<[string, () => Promise<unknown>, Record<string, unknown>]>([
    [
      'add_tables',
      () => api.addTables('token', ID, ['1']),
      { p_restaurant_id: ID, p_labels: ['1'] },
    ],
    [
      'rename_table',
      () => api.renameTable('token', TABLE_ID, 'Bar'),
      { p_table_id: TABLE_ID, p_label: 'Bar' },
    ],
    ['remove_table', () => api.removeTable('token', TABLE_ID), { p_table_id: TABLE_ID }],
    ['add_counter_code', () => api.addCounterCode('token', ID), { p_restaurant_id: ID }],
    [
      'save_welcome_gift',
      () => api.saveWelcomeGift('token', ID, GIFT),
      { p_restaurant_id: ID, p_gift: GIFT },
    ],
    ['open_restaurant', () => api.openRestaurant('token', ID), { p_restaurant_id: ID }],
  ])(
    '%s is asked as the person signed in, and answers with what there is now',
    async (name, call, body) => {
      respond({ ok: true, opening: OPENING });
      await expect(call()).resolves.toEqual({ ok: true, opening: OPENING });
      const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
      expect(new URL(url as string | URL).pathname).toBe(`/rest/v1/rpc/${name}`);
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');
      expect(JSON.parse(init?.body as string)).toEqual(body);
    },
  );

  it('passes on why something was not done', async () => {
    respond({ ok: false, error: 'owner_only' });
    await expect(api.openRestaurant('token', ID)).resolves.toEqual({
      ok: false,
      error: 'owner_only',
    });
  });
});
