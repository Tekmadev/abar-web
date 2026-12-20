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
import { PHOTO_MAX_BYTES } from './photo-limits';

vi.mock('server-only', () => ({}));
const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const api = vi.hoisted(() => ({
  createMenu: vi.fn(),
  deleteChoice: vi.fn(),
  deleteDish: vi.fn(),
  deleteDraft: vi.fn(),
  deleteSection: vi.fn(),
  editMenu: vi.fn(),
  getDraftMenu: vi.fn(),
  getMenuPreview: vi.fn(),
  markDishesReviewed: vi.fn(),
  photosIn: vi.fn(),
  photosInUse: vi.fn(),
  publishMenu: vi.fn(),
  renameMenu: vi.fn(),
  saveChoice: vi.fn(),
  saveDish: vi.fn(),
  saveSection: vi.fn(),
  saveServingWindow: vi.fn(),
  setDishAvailability: vi.fn(),
  setDishPhoto: vi.fn(),
  sortMenu: vi.fn(),
  takeDownMenu: vi.fn(),
}));
vi.mock('./menu-api', () => api);
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
const reportServerError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));
const getManagedRestaurants = vi.hoisted(() => vi.fn());
vi.mock('@/lib/orders-screen/api', () => ({ getManagedRestaurants }));
vi.mock('@/lib/env/server', () => ({ serverEnv: {} }));
vi.mock('@/lib/env/public', () => ({ publicEnv: {} }));
const photos = vi.hoisted(() => ({
  makePhoto: vi.fn(),
  storePhoto: vi.fn(),
  deletePhoto: vi.fn(),
}));
vi.mock('./photo', async (original) => ({ ...(await original<object>()), ...photos }));

const actions = await import('./menu-actions');
const { MediaStoreError } = await import('./media-store');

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
  // No photo is left behind, unless a test says so.
  api.photosIn.mockResolvedValue([]);
  api.getDraftMenu.mockResolvedValue(null);
  api.photosInUse.mockResolvedValue(new Set());
  later.length = 0;
  for (const mock of Object.values(photos)) mock.mockReset();
  reportServerError.mockReset();
  getManagedRestaurants.mockReset().mockResolvedValue([{ id: RESTAURANT }]);
  currentSession.mockReset().mockResolvedValue(OWNER);
});

describe('the actions of the Menu pages', () => {
  it('change a draft as the owner, with tidy input, and read the page again', async () => {
    const tidy = { ...section, name: 'Pizze', description: null };
    for (const [run, call, args] of [
      [actions.saveSectionAction(DRAFT_ID, section), api.saveSection, [DRAFT_ID, tidy]],
      [actions.deleteSectionAction(PIZZE_ID), api.deleteSection, [PIZZE_ID]],
      [actions.saveDishAction(DRAFT_ID, dish), api.saveDish, [DRAFT_ID, dish]],
      [actions.deleteDishAction(DISH.id), api.deleteDish, [DISH.id]],
      [actions.saveChoiceAction(DRAFT_ID, CRUST), api.saveChoice, [DRAFT_ID, CRUST]],
      [actions.deleteChoiceAction(DRAFT_ID, CRUST.id), api.deleteChoice, [DRAFT_ID, CRUST.id]],
      [actions.sortMenuAction(DRAFT_ID, order), api.sortMenu, [DRAFT_ID, order]],
      [actions.deleteDraftAction(DRAFT_ID), api.deleteDraft, [DRAFT_ID]],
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
      [
        actions.markDishesReviewedAction(DRAFT_ID, [DISH.id]),
        api.markDishesReviewed,
        [DRAFT_ID, [DISH.id]],
      ],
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
    await expect(actions.markDishesReviewedAction(DRAFT_ID, [])).resolves.toEqual(invalid);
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

describe("a dish's photo", () => {
  const PATH = `${RESTAURANT}/items/3f2c1b0a-9d8e-4c7b-8a69-5f4e3d2c1b0a`;
  const OLD = `${RESTAURANT}/items/4a3d2c1b-8e9f-4d8c-9b70-6a5f4e3d2c1b`;
  const finishLater = () => Promise.all(later.splice(0).map((task) => task()));

  it('goes on the dish once the dish is saved, and the one before it is deleted', async () => {
    api.photosIn.mockResolvedValue([{ restaurant_id: RESTAURANT, photo_path: OLD }]);
    await expect(actions.saveDishAction(DRAFT_ID, dish, PATH)).resolves.toEqual({ ok: true });
    expect(api.saveDish).toHaveBeenCalledWith(TOKEN, DRAFT_ID, dish);
    expect(api.setDishPhoto).toHaveBeenCalledWith(TOKEN, DISH.id, {
      path: PATH,
      restaurantId: RESTAURANT,
    });
    await finishLater();
    expect(photos.deletePhoto.mock.calls).toEqual([[RESTAURANT, OLD]]);
  });

  it('comes off with null, and stays when nothing is said about it', async () => {
    await actions.saveDishAction(DRAFT_ID, dish);
    expect(api.setDishPhoto).not.toHaveBeenCalled();
    await actions.saveDishAction(DRAFT_ID, dish, null);
    expect(api.setDishPhoto).toHaveBeenCalledWith(TOKEN, DISH.id, null);
  });

  it('is not touched when the dish could not be saved', async () => {
    api.saveDish.mockResolvedValue({ ok: false, error: 'no_draft' });
    await expect(actions.saveDishAction(DRAFT_ID, dish, PATH)).resolves.toEqual({
      ok: false,
      error: 'no_draft',
    });
    expect(api.setDishPhoto).not.toHaveBeenCalled();
  });

  it('is only ever one these pages stored', async () => {
    for (const wrong of ['seed/bella-casa/margherita', `${PATH}/..`, 'https://example.test/a', 7]) {
      await expect(actions.saveDishAction(DRAFT_ID, dish, wrong)).resolves.toEqual({
        ok: false,
        error: 'invalid',
      });
    }
    expect(api.saveDish).not.toHaveBeenCalled();
  });

  const form = (photo: Blob | string = new Blob(['jpeg'])) => {
    const data = new FormData();
    data.set('photo', photo);
    return data;
  };
  const MADE = { ok: true, card: Buffer.from('c'), sheet: Buffer.from('s') };

  it('is made and stored for a restaurant the person runs', async () => {
    photos.makePhoto.mockResolvedValue(MADE);
    photos.storePhoto.mockResolvedValue(PATH);
    await expect(actions.uploadDishPhotoAction(RESTAURANT, form())).resolves.toEqual({
      ok: true,
      photoPath: PATH,
    });
    expect(photos.storePhoto).toHaveBeenCalledWith(RESTAURANT, MADE);
    // It is on no dish yet, so the page has nothing new to show.
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is never stored in another restaurant's folder", async () => {
    getManagedRestaurants.mockResolvedValue([{ id: DRAFT_ID }]);
    await expect(actions.uploadDishPhotoAction(RESTAURANT, form())).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(photos.makePhoto).not.toHaveBeenCalled();
    currentSession.mockResolvedValue(null);
    await expect(actions.uploadDishPhotoAction(RESTAURANT, form())).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
  });

  it('is refused when it is no picture, or storing it fails', async () => {
    const notAnImage = { ok: false, error: 'not_an_image' };
    for (const wrong of [
      null,
      {},
      form('text'),
      form(new Blob([])),
      form(new Blob([new Uint8Array(PHOTO_MAX_BYTES + 1)])),
    ]) {
      await expect(actions.uploadDishPhotoAction(RESTAURANT, wrong)).resolves.toEqual(notAnImage);
    }
    await expect(actions.uploadDishPhotoAction('bella', form())).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(currentSession).not.toHaveBeenCalled();
    photos.makePhoto.mockResolvedValueOnce({ ok: false, error: 'too_small' });
    await expect(actions.uploadDishPhotoAction(RESTAURANT, form())).resolves.toEqual({
      ok: false,
      error: 'too_small',
    });
    photos.makePhoto.mockResolvedValue(MADE);
    const failed = new MediaStoreError('Storage answered 500 (POST)');
    photos.storePhoto.mockRejectedValueOnce(failed);
    await expect(actions.uploadDishPhotoAction(RESTAURANT, form())).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    await finishLater();
    expect(reportServerError).toHaveBeenCalledWith(failed, 'menu-editor');
  });
});
