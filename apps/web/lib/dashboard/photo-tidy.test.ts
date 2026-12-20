/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DRAFT_ID, fakeDraftDish, fakeDraftMenu, LIVE_ID } from '@/test/menu-editor-fixture';

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const mocks = vi.hoisted(() => ({
  getDraftMenu: vi.fn(),
  getMenuPreview: vi.fn(),
  photosInUse: vi.fn(),
  deletePhoto: vi.fn(),
  reportServerError: vi.fn(),
}));
vi.mock('./menu-api', () => ({
  getDraftMenu: mocks.getDraftMenu,
  getMenuPreview: mocks.getMenuPreview,
  photosInUse: mocks.photosInUse,
}));
vi.mock('@/lib/env/server', () => ({ serverEnv: {} }));
vi.mock('@/lib/env/public', () => ({ publicEnv: {} }));
vi.mock('./photo', async (original) => ({
  ...(await original<object>()),
  deletePhoto: mocks.deletePhoto,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const { draftPhotos, replacedPhotos, tidyingPhotos } = await import('./photo-tidy');

const RESTAURANT = fakeDraftMenu().restaurant_id;
const OTHER = '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f';
const photo = (last: number, restaurant = RESTAURANT) => ({
  restaurant_id: RESTAURANT,
  photo_path: `${restaurant}/items/3f2c1b0a-9d8e-4c7b-8a69-${String(last).padStart(12, '0')}`,
});
const done = () => Promise.resolve({ ok: true });
const finishLater = () => Promise.all(later.splice(0).map((task) => task()));

beforeEach(() => {
  later.length = 0;
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.photosInUse.mockResolvedValue(new Set());
  mocks.deletePhoto.mockResolvedValue(undefined);
});

describe('tidying photos', () => {
  it('deletes the photos no dish has any more, after the change', async () => {
    mocks.photosInUse.mockResolvedValue(new Set([photo(2).photo_path]));
    const before = Promise.resolve([photo(1), photo(2)]);
    await expect(tidyingPhotos('token', before, done)).resolves.toEqual({ ok: true });
    expect(mocks.photosInUse).not.toHaveBeenCalled();
    await finishLater();
    expect(mocks.photosInUse).toHaveBeenCalledWith('token', [
      photo(1).photo_path,
      photo(2).photo_path,
    ]);
    expect(mocks.deletePhoto.mock.calls).toEqual([[RESTAURANT, photo(1).photo_path]]);
  });

  it("never touches what is not in the dish's own restaurant's folder", async () => {
    const seed = { restaurant_id: RESTAURANT, photo_path: 'seed/bella-casa/margherita' };
    await tidyingPhotos('token', Promise.resolve([photo(1, OTHER), seed]), done);
    await finishLater();
    expect(mocks.deletePhoto).not.toHaveBeenCalled();
  });

  it('keeps every photo when the change did not happen', async () => {
    const refused = { ok: false, error: 'no_draft' };
    await expect(
      tidyingPhotos('token', Promise.resolve([photo(1)]), () => Promise.resolve(refused)),
    ).resolves.toEqual(refused);
    expect(later).toEqual([]);
  });

  it('never stops a change: not when reading fails, nor when deleting does', async () => {
    await expect(
      tidyingPhotos('token', Promise.reject(new Error('offline')), done),
    ).resolves.toEqual({ ok: true });
    expect(later).toEqual([]);
    const broken = new Error('storage');
    mocks.deletePhoto.mockRejectedValue(broken);
    await tidyingPhotos('token', Promise.resolve([photo(1)]), done);
    await finishLater();
    expect(mocks.reportServerError).toHaveBeenCalledWith(broken, 'menu-editor');
  });

  it('asks about a long menu in parts', async () => {
    const many = Array.from({ length: 90 }, (_, at) => photo(at + 1));
    await tidyingPhotos('token', Promise.resolve(many), done);
    await finishLater();
    expect(mocks.photosInUse.mock.calls.map(([, paths]) => (paths as string[]).length)).toEqual([
      40, 40, 10,
    ]);
    expect(mocks.deletePhoto).toHaveBeenCalledTimes(90);
  });
});

describe('the photos a change can leave behind', () => {
  const draftWith = (...paths: (string | null)[]) => {
    const [section] = fakeDraftMenu().sections;
    if (section === undefined) throw new Error('The fixture has a section');
    return fakeDraftMenu({
      sections: [{ ...section, items: paths.map((photo_path) => fakeDraftDish({ photo_path })) }],
    });
  };

  it('are those of a draft that is thrown away', async () => {
    mocks.getDraftMenu.mockResolvedValue(draftWith(photo(1).photo_path, null));
    await expect(draftPhotos('token', DRAFT_ID)).resolves.toEqual([photo(1)]);
    mocks.getDraftMenu.mockResolvedValue(null);
    await expect(draftPhotos('token', DRAFT_ID)).resolves.toEqual([]);
  });

  it('are those on the live menu that the published draft does not keep', async () => {
    mocks.getDraftMenu.mockResolvedValue(draftWith(photo(2).photo_path));
    mocks.getMenuPreview.mockResolvedValue({
      restaurant_id: RESTAURANT,
      menus: [{ sections: [{ items: [photo(1), photo(2), { photo_path: null }] }] }],
    });
    await expect(replacedPhotos('token', DRAFT_ID)).resolves.toEqual([photo(1)]);
    expect(mocks.getMenuPreview).toHaveBeenCalledWith('token', LIVE_ID);
  });

  it('are none when the menu was never published', async () => {
    mocks.getDraftMenu.mockResolvedValue(fakeDraftMenu({ live_menu_id: null }));
    await expect(replacedPhotos('token', DRAFT_ID)).resolves.toEqual([]);
    expect(mocks.getMenuPreview).not.toHaveBeenCalled();
  });
});
