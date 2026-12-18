/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeStaffMember, fakeStaffPage } from '@/test/staff-fixture';

import { addStaff, getStaff, removeStaff, setStaffPin } from './api';

vi.mock('server-only', () => ({}));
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
  return {
    path: new URL(url as string | URL).pathname,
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

const RESTAURANT = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const ANA = fakeStaffMember();

describe('the Staff page database calls', () => {
  it('reads the page as the owner', async () => {
    respond(fakeStaffPage());
    await expect(getStaff('owner-token', RESTAURANT)).resolves.toEqual(fakeStaffPage());
    expect(lastCall()).toEqual({
      path: '/rest/v1/rpc/get_staff',
      authorization: 'Bearer owner-token',
      body: { p_restaurant_id: RESTAURANT },
    });
  });

  it('says so when the caller does not run the restaurant', async () => {
    respond({ code: '42501', message: 'permission denied' }, 403);
    await expect(getStaff('diner-token', RESTAURANT)).rejects.toMatchObject({
      failure: 'signed_out',
    });
  });

  it('adds someone, gives a new PIN and removes someone', async () => {
    respond({ ok: true, staff: ANA });
    await expect(
      addStaff('owner-token', { restaurantId: RESTAURANT, name: 'Ana', pin: '4827' }),
    ).resolves.toEqual({ ok: true, staff: ANA });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/add_staff',
      body: { p_restaurant_id: RESTAURANT, p_name: 'Ana', p_pin: '4827' },
    });

    respond({ ok: false, error: 'pin_taken' });
    await expect(setStaffPin('owner-token', { staffId: ANA.id, pin: '5093' })).resolves.toEqual({
      ok: false,
      error: 'pin_taken',
    });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/set_staff_pin',
      body: { p_staff_id: ANA.id, p_pin: '5093' },
    });

    respond({ ok: true, staff: { ...ANA, active: false, has_pin: false } });
    await expect(removeStaff('owner-token', ANA.id)).resolves.toMatchObject({ ok: true });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/remove_staff',
      body: { p_staff_id: ANA.id },
    });
  });
});
