/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeGift, fakeOpening, fakeTables } from '@/test/opening-fixture';
import { fakeSetup } from '@/test/setup-fixture';

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const api = vi.hoisted(() => ({
  addCounterCode: vi.fn(),
  addTables: vi.fn(),
  openRestaurant: vi.fn(),
  removeTable: vi.fn(),
  renameTable: vi.fn(),
  saveWelcomeGift: vi.fn(),
}));
vi.mock('./opening-api', () => api);
const getRestaurantSetup = vi.hoisted(() => vi.fn());
vi.mock('./setup-api', () => ({ getRestaurantSetup }));
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
const reportServerError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const actions = await import('./opening-actions');

const OWNER = fakeSession();
const TOKEN = OWNER.accessToken;
const { id: ID } = fakeSetup();
const TABLE = fakeTables('1')[0]?.id ?? '';
const DONE = { ok: true, opening: fakeOpening() };
const NOT_FOUND = { ok: false, error: 'not_found' };
const INVALID = { ok: false, error: 'invalid' };
const { id: _id, title: _title, ...GIFT } = fakeGift();

beforeEach(() => {
  later.length = 0;
  refresh.mockReset();
  reportServerError.mockReset();
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue(DONE);
  getRestaurantSetup.mockReset().mockResolvedValue(fakeSetup());
  currentSession.mockReset().mockResolvedValue(OWNER);
});

describe('tables', () => {
  it('are added under tidy names, renamed and taken away, and the page reads itself again', async () => {
    await expect(actions.addTablesAction(ID, [' 1 ', 'Patio   1'])).resolves.toEqual(DONE);
    expect(api.addTables).toHaveBeenCalledWith(TOKEN, ID, ['1', 'Patio 1']);
    await expect(actions.renameTableAction(TABLE, ' Bar ')).resolves.toEqual(DONE);
    expect(api.renameTable).toHaveBeenCalledWith(TOKEN, TABLE, 'Bar');
    await expect(actions.removeTableAction(TABLE)).resolves.toEqual(DONE);
    expect(api.removeTable).toHaveBeenCalledWith(TOKEN, TABLE);
    await expect(actions.addCounterCodeAction(ID)).resolves.toEqual(DONE);
    expect(api.addCounterCode).toHaveBeenCalledWith(TOKEN, ID);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it('asks the database nothing about what cannot be right', async () => {
    await expect(actions.addTablesAction('bella', ['1'])).resolves.toEqual(NOT_FOUND);
    await expect(actions.addTablesAction(ID, [])).resolves.toEqual(INVALID);
    await expect(actions.addTablesAction(ID, 'one')).resolves.toEqual(INVALID);
    await expect(actions.renameTableAction(null, 'Bar')).resolves.toEqual(NOT_FOUND);
    await expect(actions.renameTableAction(TABLE, ' ')).resolves.toEqual(INVALID);
    await expect(actions.removeTableAction(7)).resolves.toEqual(NOT_FOUND);
    await expect(actions.addCounterCodeAction(undefined)).resolves.toEqual(NOT_FOUND);
    expect(currentSession).not.toHaveBeenCalled();
    for (const mock of Object.values(api)) expect(mock).not.toHaveBeenCalled();
  });

  it('keeps the page as it is when a name is taken', async () => {
    api.renameTable.mockResolvedValue({ ok: false, error: 'name_taken' });
    await expect(actions.renameTableAction(TABLE, 'Bar')).resolves.toMatchObject({ ok: false });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('the welcome gift', () => {
  it("is saved under the restaurant's name, as the database has it", async () => {
    await expect(actions.saveGiftAction(ID, GIFT)).resolves.toEqual(DONE);
    expect(api.saveWelcomeGift).toHaveBeenCalledWith(TOKEN, ID, {
      ...GIFT,
      title: 'Welcome to Bella Casa',
    });
    getRestaurantSetup.mockResolvedValue(fakeSetup({ name: 'M'.repeat(80) }));
    await actions.saveGiftAction(ID, GIFT);
    const [, , long] = api.saveWelcomeGift.mock.lastCall as [string, string, { title: string }];
    expect(long.title).toHaveLength(80);
  });

  it('is refused when it is not one, or the restaurant is not theirs', async () => {
    await expect(actions.saveGiftAction('bella', GIFT)).resolves.toEqual(NOT_FOUND);
    await expect(actions.saveGiftAction(ID, { ...GIFT, description: '' })).resolves.toEqual(
      INVALID,
    );
    getRestaurantSetup.mockResolvedValue(null);
    await expect(actions.saveGiftAction(ID, GIFT)).resolves.toEqual(NOT_FOUND);
    expect(api.saveWelcomeGift).not.toHaveBeenCalled();
  });
});

describe('opening', () => {
  it('lets guests in', async () => {
    await expect(actions.openRestaurantAction(ID)).resolves.toEqual(DONE);
    expect(api.openRestaurant).toHaveBeenCalledWith(TOKEN, ID);
    await expect(actions.openRestaurantAction('bella')).resolves.toEqual(NOT_FOUND);
  });

  it('shows again what is needed when something went missing meanwhile', async () => {
    api.openRestaurant.mockResolvedValue({ ok: false, error: 'not_ready', needs: ['menu'] });
    await expect(actions.openRestaurantAction(ID)).resolves.toMatchObject({ error: 'not_ready' });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('never throws to the browser', async () => {
    currentSession.mockResolvedValueOnce(null);
    await expect(actions.openRestaurantAction(ID)).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
    expect(refresh).toHaveBeenCalledOnce();
    api.openRestaurant.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    await expect(actions.openRestaurantAction(ID)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(later).toHaveLength(0);
    api.openRestaurant.mockRejectedValueOnce(new Error('boom'));
    await actions.openRestaurantAction(ID);
    for (const task of later) await task();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'opening');
  });
});
