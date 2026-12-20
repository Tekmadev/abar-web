/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import {
  CRUST,
  DRAFT_ID,
  fakeDraftDish,
  fakeDraftMenu,
  LIVE_ID,
  LUNCH,
  PIZZE_ID,
} from '@/test/menu-editor-fixture';

import { checkDish, checkTime, typedDish, typedTime } from './menu-flow';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const api = vi.hoisted(() => ({
  createMenu: vi.fn(),
  deleteChoice: vi.fn(),
  deleteDish: vi.fn(),
  deleteDraft: vi.fn(),
  deleteSection: vi.fn(),
  editMenu: vi.fn(),
  publishMenu: vi.fn(),
  renameMenu: vi.fn(),
  saveChoice: vi.fn(),
  saveDish: vi.fn(),
  saveSection: vi.fn(),
  saveServingWindow: vi.fn(),
  setDishAvailability: vi.fn(),
  sortMenu: vi.fn(),
  takeDownMenu: vi.fn(),
}));
vi.mock('./menu-api', () => api);
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: vi.fn() }));

const actions = await import('./menu-actions');

const OWNER = fakeSession();
const TOKEN = OWNER.accessToken;
const RESTAURANT = fakeDraftMenu().restaurant_id;
const DISH = fakeDraftDish();
const { dish } = checkDish(DISH.id, typedDish(DISH, PIZZE_ID));
const { window } = checkTime(typedTime(LUNCH));
const section = { id: PIZZE_ID, name: ' Pizze ', description: ' ', availability_id: null };
const order = [{ section_id: PIZZE_ID, item_ids: [DISH.id] }];

beforeEach(() => {
  refresh.mockReset();
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue({ ok: true });
  currentSession.mockReset().mockResolvedValue(OWNER);
});

describe('the actions of the Menu pages', () => {
  it('change a draft as the owner, with tidy input, and read the page again', async () => {
    const tidy = { ...section, name: 'Pizze', description: null };
    for (const [run, call, args] of [
      [actions.saveSectionAction(DRAFT_ID, section), api.saveSection, [DRAFT_ID, tidy]],
      [actions.deleteSectionAction(PIZZE_ID), api.deleteSection, [PIZZE_ID, PIZZE_ID]],
      [actions.saveDishAction(DRAFT_ID, dish), api.saveDish, [DRAFT_ID, dish]],
      [actions.deleteDishAction(DISH.id), api.deleteDish, [DISH.id, DISH.id]],
      [actions.saveChoiceAction(DRAFT_ID, CRUST), api.saveChoice, [DRAFT_ID, CRUST]],
      [actions.deleteChoiceAction(DRAFT_ID, CRUST.id), api.deleteChoice, [DRAFT_ID, CRUST.id]],
      [actions.sortMenuAction(DRAFT_ID, order), api.sortMenu, [DRAFT_ID, order]],
      [actions.deleteDraftAction(DRAFT_ID), api.deleteDraft, [DRAFT_ID, DRAFT_ID]],
      [
        actions.renameMenuAction(DRAFT_ID, ' Late  supper '),
        api.renameMenu,
        [DRAFT_ID, 'Late supper'],
      ],
      [
        actions.setDishAvailabilityAction(DISH.id, 'sold_out_today'),
        api.setDishAvailability,
        [DISH.id, 'sold_out_today'],
      ],
      [
        actions.saveServingWindowAction(RESTAURANT, window),
        api.saveServingWindow,
        [RESTAURANT, window],
      ],
      [actions.takeDownMenuAction(LIVE_ID), api.takeDownMenu, [LIVE_ID]],
    ] as const) {
      refresh.mockReset();
      await expect(run).resolves.toEqual({ ok: true });
      expect(call).toHaveBeenCalledWith(TOKEN, ...args);
    }
  });

  it('refresh the page after a change, and when the draft is gone, but not when signed out', async () => {
    await actions.saveDishAction(DRAFT_ID, dish);
    expect(refresh).toHaveBeenCalledTimes(1);
    api.saveDish.mockResolvedValue({ ok: false, error: 'no_draft' });
    await actions.saveDishAction(DRAFT_ID, dish);
    expect(refresh).toHaveBeenCalledTimes(2);
    api.saveDish.mockResolvedValue({ ok: false, error: 'too_many' });
    await actions.saveDishAction(DRAFT_ID, dish);
    currentSession.mockResolvedValue(null);
    await expect(actions.saveDishAction(DRAFT_ID, dish)).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('open a menu and publish one without reading the page again: it leaves', async () => {
    api.createMenu.mockResolvedValue({ ok: true, menu_id: DRAFT_ID });
    await actions.createMenuAction(RESTAURANT, DRAFT_ID, ' Brunch ');
    expect(api.createMenu).toHaveBeenCalledWith(TOKEN, {
      restaurantId: RESTAURANT,
      menuId: DRAFT_ID,
      name: 'Brunch',
    });
    await actions.editMenuAction(LIVE_ID);
    expect(api.editMenu).toHaveBeenCalledWith(TOKEN, LIVE_ID);
    await actions.publishMenuAction(DRAFT_ID, true);
    expect(api.publishMenu).toHaveBeenLastCalledWith(TOKEN, DRAFT_ID, true);
    // Only a real yes counts as having checked the allergens.
    await actions.publishMenuAction(DRAFT_ID, 'true');
    expect(api.publishMenu).toHaveBeenLastCalledWith(TOKEN, DRAFT_ID, false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('ask the database nothing about what cannot be right', async () => {
    const invalid = { ok: false, error: 'invalid' };
    const notFound = { ok: false, error: 'not_found' };
    await expect(actions.createMenuAction(RESTAURANT, DRAFT_ID, '  ')).resolves.toEqual(invalid);
    await expect(actions.createMenuAction('bella', DRAFT_ID, 'A')).resolves.toEqual(notFound);
    await expect(actions.createMenuAction(RESTAURANT, null, 'A')).resolves.toEqual(notFound);
    await expect(actions.editMenuAction('menu')).resolves.toEqual(notFound);
    await expect(actions.takeDownMenuAction({})).resolves.toEqual(notFound);
    await expect(actions.renameMenuAction('menu', 'A')).resolves.toEqual(notFound);
    await expect(actions.renameMenuAction(DRAFT_ID, 'A'.repeat(61))).resolves.toEqual(invalid);
    await expect(actions.deleteDraftAction('menu')).resolves.toEqual(notFound);
    await expect(actions.publishMenuAction('menu', true)).resolves.toEqual({
      ok: false,
      error: 'no_draft',
    });
    await expect(actions.saveDishAction('menu', dish)).resolves.toEqual(notFound);
    for (const wrong of [
      null,
      { ...dish, name: '' },
      { ...dish, base_price_cents: -1 },
      { ...dish, restaurant_id: RESTAURANT },
    ]) {
      await expect(actions.saveDishAction(DRAFT_ID, wrong)).resolves.toEqual(invalid);
    }
    await expect(actions.setDishAvailabilityAction(DISH.id, 'gone')).resolves.toEqual(invalid);
    expect(currentSession).not.toHaveBeenCalled();
  });

  it('never throw to the browser', async () => {
    api.saveDish.mockRejectedValue(new UserApiError('unavailable', 'boom'));
    await expect(actions.saveDishAction(DRAFT_ID, dish)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    api.publishMenu.mockRejectedValue(new Error('boom'));
    await expect(actions.publishMenuAction(DRAFT_ID, true)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});
