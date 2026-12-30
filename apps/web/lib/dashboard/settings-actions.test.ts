/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { FAKE_SCREEN, fakeSettings } from '@/test/settings-fixture';

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const api = vi.hoisted(() => ({
  deleteRestaurant: vi.fn(),
  saveHalal: vi.fn(),
  saveOrdering: vi.fn(),
  setOrderAnyTime: vi.fn(),
  setRestaurantPaused: vi.fn(),
  signOutScreen: vi.fn(),
}));
vi.mock('./settings-api', () => api);
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
const reportServerError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const actions = await import('./settings-actions');

const OWNER = fakeSession();
const TOKEN = OWNER.accessToken;
const { id: ID } = fakeManagedRestaurant();
const DONE = { ok: true, settings: fakeSettings() };
const NOT_FOUND = { ok: false, error: 'not_found' };
const ELSEWHERE = { takes_orders: false, order_url: 'https://order.example.test/bella' };

beforeEach(() => {
  later.length = 0;
  refresh.mockReset();
  reportServerError.mockReset();
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue(DONE);
  api.deleteRestaurant.mockResolvedValue({ ok: true });
  currentSession.mockReset().mockResolvedValue(OWNER);
});

describe('the settings', () => {
  it('are changed, and the page reads itself again', async () => {
    await expect(actions.saveOrderingAction(ID, ELSEWHERE)).resolves.toEqual(DONE);
    expect(api.saveOrdering).toHaveBeenCalledWith(TOKEN, ID, ELSEWHERE);
    await expect(actions.setPausedAction(ID, true)).resolves.toEqual(DONE);
    expect(api.setRestaurantPaused).toHaveBeenCalledWith(TOKEN, ID, true);
    await expect(actions.signOutScreenAction(FAKE_SCREEN.id)).resolves.toEqual(DONE);
    expect(api.signOutScreen).toHaveBeenCalledWith(TOKEN, FAKE_SCREEN.id);
    await expect(actions.setOrderAnyTimeAction(ID, true)).resolves.toEqual(DONE);
    expect(api.setOrderAnyTime).toHaveBeenCalledWith(TOKEN, ID, true);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it('say who certified a halal menu, on one line, and take it back', async () => {
    await expect(actions.saveHalalAction(ID, '  Example\n Halal Board ')).resolves.toEqual(DONE);
    expect(api.saveHalal).toHaveBeenLastCalledWith(TOKEN, ID, 'Example Halal Board');
    await expect(actions.saveHalalAction(ID, null)).resolves.toEqual(DONE);
    expect(api.saveHalal).toHaveBeenLastCalledWith(TOKEN, ID, null);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('ask the database nothing about what cannot be right', async () => {
    await expect(actions.saveOrderingAction('bella', ELSEWHERE)).resolves.toEqual(NOT_FOUND);
    for (const ordering of [
      null,
      { takes_orders: false },
      { ...ELSEWHERE, order_url: 'http://order.example.test' },
      { ...ELSEWHERE, status: 'live' },
    ]) {
      await expect(actions.saveOrderingAction(ID, ordering)).resolves.toEqual({
        ok: false,
        error: 'needs_link',
      });
    }
    await expect(actions.saveHalalAction('bella', 'Example Halal Board')).resolves.toEqual(
      NOT_FOUND,
    );
    for (const name of ['', ' \n ', 'x', 'x'.repeat(81), true, undefined]) {
      await expect(actions.saveHalalAction(ID, name)).resolves.toEqual({
        ok: false,
        error: 'needs_certifier',
      });
    }
    await expect(actions.setPausedAction(ID, 'yes')).resolves.toEqual(NOT_FOUND);
    await expect(actions.setPausedAction(7, true)).resolves.toEqual(NOT_FOUND);
    await expect(actions.setOrderAnyTimeAction(ID, 'on')).resolves.toEqual(NOT_FOUND);
    await expect(actions.setOrderAnyTimeAction(null, true)).resolves.toEqual(NOT_FOUND);
    await expect(actions.signOutScreenAction(undefined)).resolves.toEqual(NOT_FOUND);
    await expect(actions.deleteRestaurantAction('bella', 'Bella Casa')).resolves.toEqual(NOT_FOUND);
    for (const name of ['  ', null, 'x'.repeat(200)]) {
      await expect(actions.deleteRestaurantAction(ID, name)).resolves.toEqual({
        ok: false,
        error: 'wrong_name',
      });
    }
    expect(currentSession).not.toHaveBeenCalled();
    for (const mock of Object.values(api)) expect(mock).not.toHaveBeenCalled();
  });

  it('show what is there now when a change came too late, and stay when a link is refused', async () => {
    api.signOutScreen.mockResolvedValue(NOT_FOUND);
    await expect(actions.signOutScreenAction(FAKE_SCREEN.id)).resolves.toEqual(NOT_FOUND);
    expect(refresh).toHaveBeenCalledTimes(1);
    api.saveOrdering.mockResolvedValue({ ok: false, error: 'needs_link' });
    await actions.saveOrderingAction(ID, ELSEWHERE);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('say when the sign-in ended or the database is out of reach', async () => {
    currentSession.mockResolvedValue(null);
    await expect(actions.setPausedAction(ID, true)).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    currentSession.mockResolvedValue(OWNER);
    api.setRestaurantPaused.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(actions.setPausedAction(ID, true)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(later).toHaveLength(0);
    api.setRestaurantPaused.mockRejectedValue(new Error('broken'));
    await expect(actions.setPausedAction(ID, true)).resolves.toMatchObject({ ok: false });
    expect(later).toHaveLength(1);
  });
});

it('deletes a restaurant by its name, and leaves the page alone', async () => {
  await expect(actions.deleteRestaurantAction(ID, ' Bella Casa ')).resolves.toEqual({ ok: true });
  expect(api.deleteRestaurant).toHaveBeenCalledWith(TOKEN, ID, 'Bella Casa');
  expect(refresh).not.toHaveBeenCalled();
});
