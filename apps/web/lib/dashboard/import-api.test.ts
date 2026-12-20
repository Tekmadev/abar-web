/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeProgress, IMPORT_ID } from '@/test/menu-import-fixture';

import * as api from './import-api';

vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown) => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body))));
};
function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  const address = new URL(url as string | URL);
  return {
    path: address.pathname.replace('/rest/v1/', ''),
    filters: Object.fromEntries(address.searchParams),
    authorization: new Headers(init?.headers).get('authorization'),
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

const RESTAURANT = fakeProgress().restaurant_id;

describe('menu imports as their owner', () => {
  it('start with the names and kinds of the files', async () => {
    respond({ ok: true, files: ['a/b/1.pdf'] });
    const files = [{ name: 'Dinner.pdf', type: 'pdf' as const }];
    await expect(
      api.startMenuImport('token', { restaurantId: RESTAURANT, importId: IMPORT_ID, files }),
    ).resolves.toEqual({ ok: true, files: ['a/b/1.pdf'] });
    expect(lastCall()).toMatchObject({
      path: 'rpc/start_menu_import',
      authorization: 'Bearer token',
      body: { p_restaurant_id: RESTAURANT, p_import_id: IMPORT_ID, p_files: files },
    });
  });

  it('say how they are doing, or that there is none', async () => {
    respond(fakeProgress());
    await expect(api.getMenuImport('token', IMPORT_ID)).resolves.toEqual(fakeProgress());
    expect(lastCall()).toMatchObject({
      path: 'rpc/get_menu_import',
      body: { p_import_id: IMPORT_ID },
    });
    respond(null);
    await expect(api.getMenuImport('token', IMPORT_ID)).resolves.toBeNull();
  });

  it('can be tried again', async () => {
    respond({ ok: false, error: 'too_many' });
    await expect(api.retryMenuImport('token', IMPORT_ID)).resolves.toEqual({
      ok: false,
      error: 'too_many',
    });
    expect(lastCall()).toMatchObject({ path: 'rpc/retry_menu_import' });
  });

  it('are remembered for a day while they are read, and when they failed', async () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    const recent = async (status: string | null) => {
      respond(status === null ? [] : [{ id: IMPORT_ID, status }]);
      return api.getRecentImport('token', RESTAURANT, now);
    };
    await expect(recent('processing')).resolves.toEqual({ id: IMPORT_ID, status: 'reading' });
    expect(lastCall()).toMatchObject({
      path: 'menu_imports',
      filters: {
        restaurant_id: `eq.${RESTAURANT}`,
        status: 'neq.queued',
        created_at: 'gte.2026-12-19T12:00:00.000Z',
        limit: '1',
      },
    });
    await expect(recent('failed')).resolves.toEqual({ id: IMPORT_ID, status: 'failed' });
    for (const over of ['needs_review', 'done', null]) {
      await expect(recent(over)).resolves.toBeNull();
    }
  });
});
