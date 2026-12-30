/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeGift } from '@/test/opening-fixture';
import { fakeSetup } from '@/test/setup-fixture';

vi.mock('next/server', () => ({ after: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
  parse: (await original<typeof UserApi>()).parse,
  request,
}));
const getRestaurantSetup = vi.hoisted(() => vi.fn());
vi.mock('./setup-api', () => ({ getRestaurantSetup }));
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: vi.fn() }));

const { saveBirthdayGiftAction, saveWinbackGiftAction, setRemindersAction } =
  await import('./automations-actions');

const OWNER = fakeSession();
const { id: ID } = fakeSetup();
const { id: _id, title: _title, ...GIFT } = fakeGift();
const NOW = { birthday_gift: null, reminders: true };

beforeEach(() => {
  refresh.mockReset();
  request.mockReset().mockResolvedValue(NOW);
  getRestaurantSetup.mockReset().mockResolvedValue(fakeSetup({ name: 'Bella Casa' }));
  currentSession.mockReset().mockResolvedValue(OWNER);
});

describe('the birthday gift', () => {
  it("is saved under the restaurant's name, tidied, and the page reads itself again", async () => {
    await expect(
      saveBirthdayGiftAction(ID, { ...GIFT, description: ' A free   dessert ' }),
    ).resolves.toEqual({ ok: true, automations: NOW });
    expect(request).toHaveBeenCalledExactlyOnceWith('rpc/save_birthday_gift', OWNER.accessToken, {
      method: 'POST',
      body: {
        p_restaurant_id: ID,
        p_gift: { ...GIFT, title: 'Happy birthday from Bella Casa' },
      },
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('has a name that fits, however long the restaurant’s is', async () => {
    getRestaurantSetup.mockResolvedValue(fakeSetup({ name: 'B'.repeat(80) }));
    await saveBirthdayGiftAction(ID, GIFT);
    expect(request).toHaveBeenCalledWith(
      'rpc/save_birthday_gift',
      OWNER.accessToken,
      expect.objectContaining({
        body: {
          p_restaurant_id: ID,
          p_gift: { ...GIFT, title: `Happy birthday from ${'B'.repeat(60)}` },
        },
      }),
    );
  });

  it('is stopped with nothing', async () => {
    await expect(saveBirthdayGiftAction(ID, null)).resolves.toMatchObject({ ok: true });
    expect(request).toHaveBeenCalledWith('rpc/save_birthday_gift', OWNER.accessToken, {
      method: 'POST',
      body: { p_restaurant_id: ID, p_gift: null },
    });
  });

  it('asks the database nothing about what cannot be right', async () => {
    await expect(saveBirthdayGiftAction('bella', GIFT)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    for (const gift of [undefined, 'cake', { ...GIFT, description: ' ' }, fakeGift()]) {
      await expect(saveBirthdayGiftAction(ID, gift)).resolves.toEqual({
        ok: false,
        error: 'invalid',
      });
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('is not saved for a restaurant that is not there', async () => {
    getRestaurantSetup.mockResolvedValue(null);
    await expect(saveBirthdayGiftAction(ID, GIFT)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('the win-back gift', () => {
  const WINBACK = { ...GIFT, days_since_visit: 30 };

  it("is saved with its days, under the restaurant's name", async () => {
    await expect(saveWinbackGiftAction(ID, WINBACK)).resolves.toEqual({
      ok: true,
      automations: NOW,
    });
    expect(request).toHaveBeenCalledExactlyOnceWith('rpc/save_winback_gift', OWNER.accessToken, {
      method: 'POST',
      body: { p_restaurant_id: ID, p_gift: { ...WINBACK, title: 'We miss you at Bella Casa' } },
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('is stopped with nothing', async () => {
    await expect(saveWinbackGiftAction(ID, null)).resolves.toMatchObject({ ok: true });
    expect(request).toHaveBeenCalledWith('rpc/save_winback_gift', OWNER.accessToken, {
      method: 'POST',
      body: { p_restaurant_id: ID, p_gift: null },
    });
  });

  it('needs its days, and a birthday gift has none', async () => {
    const invalid = { ok: false, error: 'invalid' };
    await expect(saveWinbackGiftAction(ID, GIFT)).resolves.toEqual(invalid);
    await expect(saveWinbackGiftAction(ID, { ...GIFT, days_since_visit: 6 })).resolves.toEqual(
      invalid,
    );
    await expect(saveBirthdayGiftAction(ID, WINBACK)).resolves.toEqual(invalid);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('reminders', () => {
  it('are switched on and off', async () => {
    request.mockResolvedValue({ ...NOW, reminders: false });
    await expect(setRemindersAction(ID, false)).resolves.toEqual({
      ok: true,
      automations: { ...NOW, reminders: false },
    });
    expect(request).toHaveBeenCalledWith('rpc/set_reminders', OWNER.accessToken, {
      method: 'POST',
      body: { p_restaurant_id: ID, p_enabled: false },
    });
    await expect(setRemindersAction(ID, 'off')).resolves.toEqual({ ok: false, error: 'invalid' });
    await expect(setRemindersAction(1, true)).resolves.toEqual({ ok: false, error: 'not_found' });
  });

  it('say why not, and never throw to the browser', async () => {
    request.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    await expect(setRemindersAction(ID, true)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(refresh).not.toHaveBeenCalled();
    currentSession.mockResolvedValue(null);
    await expect(setRemindersAction(ID, true)).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
});
