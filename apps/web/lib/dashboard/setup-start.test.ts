/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeOpening } from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { fakeSetup } from '@/test/setup-fixture';

const mocks = vi.hoisted(() => ({
  readSession: vi.fn(),
  getManagedRestaurants: vi.fn(),
  getRestaurantSetup: vi.fn(),
  getOpening: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/auth/server', () => ({ readSession: mocks.readSession }));
vi.mock('@/lib/orders-screen/api', () => ({ getManagedRestaurants: mocks.getManagedRestaurants }));
vi.mock('./opening-api', () => ({ getOpening: mocks.getOpening }));
vi.mock('./setup-api', () => ({ getRestaurantSetup: mocks.getRestaurantSetup }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));

const { startSetup } = await import('./setup-start');

const OWNER = fakeSession();
const OPEN = fakeManagedRestaurant({ status: 'live' });
const DRAFT = fakeManagedRestaurant({
  id: '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f',
  slug: 'cafe-example',
  name: 'Café Example',
  status: 'draft',
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readSession.mockResolvedValue(OWNER);
  mocks.getManagedRestaurants.mockResolvedValue([OPEN, DRAFT]);
  mocks.getRestaurantSetup.mockImplementation((_token: string, id: string) =>
    Promise.resolve(fakeSetup({ id })),
  );
  mocks.getOpening.mockResolvedValue(fakeOpening());
});

describe('startSetup', () => {
  it('asks for a sign-in without a session, and on an Orders screen', async () => {
    mocks.readSession.mockResolvedValueOnce(null);
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'signed_out' });
    mocks.readSession.mockResolvedValueOnce(fakeSession({ is_anonymous: true, phone: '' }));
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'signed_out' });
    expect(mocks.getManagedRestaurants).not.toHaveBeenCalled();
  });

  it('starts a new restaurant for someone who runs none, or none that is unfinished', async () => {
    mocks.getManagedRestaurants.mockResolvedValueOnce([]);
    await expect(startSetup(undefined)).resolves.toEqual({
      kind: 'ready',
      restaurant: null,
      setup: null,
      opening: null,
    });
    mocks.getManagedRestaurants.mockResolvedValueOnce([OPEN, { ...DRAFT, role: 'manager' }]);
    await expect(startSetup(undefined)).resolves.toMatchObject({ restaurant: null });
    expect(mocks.getRestaurantSetup).not.toHaveBeenCalled();
  });

  it('goes on with the unfinished one, or the one the address names', async () => {
    await expect(startSetup(undefined)).resolves.toEqual({
      kind: 'ready',
      restaurant: DRAFT,
      setup: fakeSetup({ id: DRAFT.id }),
      opening: fakeOpening(),
    });
    expect(mocks.getRestaurantSetup).toHaveBeenCalledWith(OWNER.accessToken, DRAFT.id);
    await expect(startSetup('bella-casa')).resolves.toMatchObject({ restaurant: OPEN });
    await expect(startSetup('not-theirs')).resolves.toMatchObject({ restaurant: DRAFT });
  });

  it('does without what opening needs while the database cannot say', async () => {
    mocks.getOpening.mockRejectedValueOnce(new UserApiError('unavailable', 'not there yet'));
    await expect(startSetup(undefined)).resolves.toMatchObject({ kind: 'ready', opening: null });
    mocks.getOpening.mockRejectedValueOnce(new UserApiError('signed_out', 'no'));
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'signed_out' });
  });

  it('asks for a sign-in again when the database refuses the session', async () => {
    mocks.getRestaurantSetup.mockRejectedValue(new UserApiError('signed_out', 'no'));
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'signed_out' });
  });

  it('fails without a report when the database is out of reach, with one for a bug', async () => {
    mocks.getRestaurantSetup.mockResolvedValueOnce(null);
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'failed' });
    mocks.getManagedRestaurants.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'failed' });
    expect(mocks.reportServerError).not.toHaveBeenCalled();
    const bug = new Error('boom');
    mocks.getRestaurantSetup.mockRejectedValueOnce(bug);
    await expect(startSetup(undefined)).resolves.toEqual({ kind: 'failed' });
    expect(mocks.reportServerError).toHaveBeenCalledWith(bug, 'setup');
  });
});
