/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({
  readSession: vi.fn(),
  getManagedRestaurants: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/auth/server', () => ({ readSession: mocks.readSession }));
vi.mock('@/lib/orders-screen/api', () => ({ getManagedRestaurants: mocks.getManagedRestaurants }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));

const { startDashboard } = await import('./start');

const OWNER = fakeSession();
const BELLA = fakeManagedRestaurant();
const CAFE = fakeManagedRestaurant({
  id: '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f',
  slug: 'cafe-example',
  name: 'Café Example',
  role: 'manager',
});
const load = vi.fn<(token: string, id: string) => Promise<string>>();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readSession.mockResolvedValue(OWNER);
  mocks.getManagedRestaurants.mockResolvedValue([BELLA, CAFE]);
  load.mockImplementation((_token, id) => Promise.resolve(`page of ${id}`));
});

describe('startDashboard', () => {
  it('asks for a sign-in without a session, and on an Orders screen', async () => {
    mocks.readSession.mockResolvedValueOnce(null);
    await expect(startDashboard(undefined, load)).resolves.toEqual({ kind: 'signed_out' });
    mocks.readSession.mockResolvedValueOnce(fakeSession({ is_anonymous: true, phone: '' }));
    await expect(startDashboard(undefined, load)).resolves.toEqual({ kind: 'signed_out' });
    expect(mocks.getManagedRestaurants).not.toHaveBeenCalled();
  });

  it('opens on the first restaurant, or the one the address names', async () => {
    await expect(startDashboard(undefined, load)).resolves.toEqual({
      kind: 'ready',
      signedInAs: '+1 (416) 555-0123',
      restaurant: BELLA,
      restaurants: [BELLA, CAFE],
      page: `page of ${BELLA.id}`,
    });
    expect(load).toHaveBeenCalledWith(OWNER.accessToken, BELLA.id);
    await expect(startDashboard('cafe-example', load)).resolves.toMatchObject({ restaurant: CAFE });
    await expect(startDashboard('not-theirs', load)).resolves.toMatchObject({ restaurant: BELLA });
  });

  it('tells a diner that their account runs no restaurant', async () => {
    mocks.getManagedRestaurants.mockResolvedValue([]);
    await expect(startDashboard(undefined, load)).resolves.toEqual({
      kind: 'no_restaurant',
      signedInAs: '+1 (416) 555-0123',
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('asks for a sign-in again when the database refuses the session', async () => {
    load.mockRejectedValue(new UserApiError('signed_out', 'no'));
    await expect(startDashboard(undefined, load)).resolves.toEqual({ kind: 'signed_out' });
  });

  it('fails without a report when the database is out of reach, with one for a bug', async () => {
    mocks.getManagedRestaurants.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    await expect(startDashboard(undefined, load)).resolves.toEqual({ kind: 'failed' });
    expect(mocks.reportServerError).not.toHaveBeenCalled();
    const bug = new Error('boom');
    load.mockRejectedValue(bug);
    await expect(startDashboard(undefined, load)).resolves.toEqual({ kind: 'failed' });
    expect(mocks.reportServerError).toHaveBeenCalledWith(bug, 'dashboard');
  });
});
