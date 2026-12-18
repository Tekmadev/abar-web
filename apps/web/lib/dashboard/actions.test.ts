/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeStaffMember } from '@/test/staff-fixture';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const mocks = vi.hoisted(() => ({
  addStaff: vi.fn(),
  setStaffPin: vi.fn(),
  removeStaff: vi.fn(),
  currentSession: vi.fn(),
}));
vi.mock('./api', () => ({
  addStaff: mocks.addStaff,
  setStaffPin: mocks.setStaffPin,
  removeStaff: mocks.removeStaff,
}));
vi.mock('@/lib/auth/server', () => ({ currentSession: mocks.currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: vi.fn() }));

const { addStaffAction, removeStaffAction, setStaffPinAction } = await import('./actions');

const OWNER = fakeSession();
const RESTAURANT = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const ANA = fakeStaffMember();

beforeEach(() => {
  refresh.mockReset();
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.currentSession.mockResolvedValue(OWNER);
});

describe('the Staff page actions', () => {
  it('adds someone as the owner, with the name trimmed, and reads the page again', async () => {
    mocks.addStaff.mockResolvedValue({ ok: true, staff: ANA });
    await expect(addStaffAction(RESTAURANT, '  Ana ', '4827')).resolves.toEqual({
      ok: true,
      staff: ANA,
    });
    expect(mocks.addStaff).toHaveBeenCalledWith(OWNER.accessToken, {
      restaurantId: RESTAURANT,
      name: 'Ana',
      pin: '4827',
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('asks the database nothing about what cannot be a name, a PIN or a person', async () => {
    await expect(addStaffAction('bella-casa', 'Ana', '4827')).resolves.toMatchObject({
      error: 'not_found',
    });
    await expect(addStaffAction(RESTAURANT, '   ', '4827')).resolves.toMatchObject({
      error: 'invalid_name',
    });
    await expect(addStaffAction(RESTAURANT, 'A'.repeat(61), '4827')).resolves.toMatchObject({
      error: 'invalid_name',
    });
    for (const pin of ['', '482', '4827193', '48a7', 4827, null]) {
      await expect(addStaffAction(RESTAURANT, 'Ana', pin)).resolves.toMatchObject({
        error: 'invalid_pin',
      });
      await expect(setStaffPinAction(ANA.id, pin)).resolves.toMatchObject({
        error: 'invalid_pin',
      });
    }
    await expect(setStaffPinAction('ana', '4827')).resolves.toMatchObject({ error: 'not_found' });
    await expect(removeStaffAction({ id: ANA.id })).resolves.toMatchObject({ error: 'not_found' });
    expect(mocks.currentSession).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("passes the database's refusal on, and leaves the page as it is", async () => {
    mocks.setStaffPin.mockResolvedValue({ ok: false, error: 'pin_taken' });
    await expect(setStaffPinAction(ANA.id, '5093')).resolves.toEqual({
      ok: false,
      error: 'pin_taken',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('brings the page up to date when the person is gone or the sign-in ended', async () => {
    mocks.removeStaff.mockResolvedValueOnce({ ok: false, error: 'not_found' });
    await expect(removeStaffAction(ANA.id)).resolves.toMatchObject({ error: 'not_found' });
    expect(refresh).toHaveBeenCalledTimes(1);

    mocks.removeStaff.mockRejectedValueOnce(new UserApiError('signed_out', 'no'));
    await expect(removeStaffAction(ANA.id)).resolves.toMatchObject({ error: 'signed_out' });
    mocks.currentSession.mockResolvedValue(null);
    await expect(removeStaffAction(ANA.id)).resolves.toMatchObject({ error: 'signed_out' });
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('says it did not go through when the database cannot be reached', async () => {
    mocks.removeStaff.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(removeStaffAction(ANA.id)).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(refresh).not.toHaveBeenCalled();
  });
});
