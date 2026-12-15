/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedAnswers as seed, seedProfile } from '@/test/restaurant-fixture';

import {
  getPublishedMenu,
  getRestaurantProfile,
  resolveQrCode,
  RESTAURANT_API_TIMEOUT_MS,
  RestaurantApiError,
} from './api';

// Settable per test: the page's public Supabase settings can be missing.
const env = vi.hoisted(
  (): Record<
    'NEXT_PUBLIC_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    string | undefined
  > => ({
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199/',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }),
);
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const fetchMock = vi.fn<typeof fetch>();

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:3199/';
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('getRestaurantProfile', () => {
  it('asks Supabase with the publishable key in the apikey header only', async () => {
    fetchMock.mockResolvedValueOnce(answer([seed.profiles['bella-casa']]));
    const profile = await getRestaurantProfile('bella-casa');
    expect(profile?.name).toBe('Bella Casa');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://127.0.0.1:3199/rest/v1/rpc/get_restaurant_profile');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      apikey: 'sb_publishable_test',
      'content-type': 'application/json',
      accept: 'application/json',
    });
    expect(init?.body).toBe(JSON.stringify({ p_slug: 'bella-casa' }));
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(RESTAURANT_API_TIMEOUT_MS).toBe(8000);
  });

  it('is null for a restaurant that is not there, or not live', async () => {
    fetchMock.mockResolvedValueOnce(answer([]));
    await expect(getRestaurantProfile('nobody-here')).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(answer(null));
    await expect(getRestaurantProfile('nobody-else')).resolves.toBeNull();
  });

  it('never asks for a slug that cannot exist', async () => {
    await expect(getRestaurantProfile('Not_A_Slug')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails when the server errs, cannot be reached, or answers something else', async () => {
    fetchMock.mockResolvedValueOnce(answer({ message: 'Boom' }, 500));
    await expect(getRestaurantProfile('bella-casa')).rejects.toThrow(
      new RestaurantApiError('get_restaurant_profile answered 500.'),
    );
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(getRestaurantProfile('bella-casa')).rejects.toThrow('could not be reached');
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    await expect(getRestaurantProfile('bella-casa')).rejects.toThrow('did not answer with JSON');
    fetchMock.mockResolvedValueOnce(answer([{ ...seedProfile('bella-casa'), status: 'gone' }]));
    await expect(getRestaurantProfile('bella-casa')).rejects.toThrow(
      'did not match the shared schema',
    );
  });

  it('fails without Supabase settings, before asking anything', async () => {
    env.NEXT_PUBLIC_SUPABASE_URL = undefined;
    await expect(getRestaurantProfile('bella-casa')).rejects.toBeInstanceOf(RestaurantApiError);
    env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:3199';
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = undefined;
    await expect(getRestaurantProfile('bella-casa')).rejects.toBeInstanceOf(RestaurantApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getPublishedMenu', () => {
  it('reads the menu, checked against the shared schema', async () => {
    fetchMock.mockResolvedValueOnce(answer(seed.menus['bella-casa']));
    const menu = await getPublishedMenu('bella-casa');
    expect(menu?.menus[0]?.sections[0]?.name).toBe('Antipasti');
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ p_slug: 'bella-casa' }));
  });

  it('is null for a restaurant that is not visible, and never asks for a bad slug', async () => {
    fetchMock.mockResolvedValueOnce(answer(null));
    await expect(getPublishedMenu('quiet-corner')).resolves.toBeNull();
    await expect(getPublishedMenu('Not_A_Slug')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails on an answer in another shape', async () => {
    fetchMock.mockResolvedValueOnce(answer({ menus: 'none' }));
    await expect(getPublishedMenu('bella-casa')).rejects.toThrow('did not match the shared schema');
  });
});

describe('resolveQrCode', () => {
  const table = {
    restaurant_slug: 'bella-casa',
    restaurant_name: 'Bella Casa',
    table_id: '00000000-0000-4000-8000-0000000e2e12',
    table_label: '12',
    kind: 'table',
  };

  it('looks the code up as it is stored: upper case, without spaces or dashes', async () => {
    fetchMock.mockResolvedValueOnce(answer([table]));
    await expect(resolveQrCode('7kq2-mxpa')).resolves.toEqual(table);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ p_code: '7KQ2MXPA' }));
  });

  it('is null for a code not in use, and never asks for one that cannot be a code', async () => {
    fetchMock.mockResolvedValueOnce(answer([]));
    await expect(resolveQrCode('ZZZZZZZZ')).resolves.toBeNull();
    await expect(resolveQrCode('unavailable')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails on an answer in another shape', async () => {
    fetchMock.mockResolvedValueOnce(answer([{ ...table, kind: 'boat' }]));
    await expect(resolveQrCode('7KQ2MXPA')).rejects.toThrow('did not match the shared schema');
  });
});
