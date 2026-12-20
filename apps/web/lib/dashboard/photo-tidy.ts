import 'server-only';

import { after } from 'next/server';

import { reportServerError } from '@/lib/report-server-error';

import { getDraftMenu, getMenuPreview, photosInUse, type StoredPhoto } from './menu-api';
import { deletePhoto, photoRestaurant } from './photo';

/**
 * Photos no dish has any more are deleted: an owner who takes a photo off a dish expects it gone.
 * A live dish and its copy in a draft have the same photo, so which ones are left over is asked
 * after the change, of every menu.
 */

/** In one question to the database, so that the address stays short. */
const AT_ONCE = 40;

async function deleteLeftOver(accessToken: string, photos: readonly StoredPhoto[]): Promise<void> {
  // Only from the folder of the restaurant the dish was on: deleting is done with the secret key,
  // and a path on a dish is whatever its owner put there.
  const own = new Map(
    photos
      .filter(({ restaurant_id, photo_path }) => photoRestaurant(photo_path) === restaurant_id)
      .map(({ restaurant_id, photo_path }) => [photo_path, restaurant_id]),
  );
  const paths = [...own.keys()];
  for (let from = 0; from < paths.length; from += AT_ONCE) {
    const some = paths.slice(from, from + AT_ONCE);
    const used = await photosInUse(accessToken, some);
    for (const path of some) {
      const restaurantId = own.get(path);
      if (!used.has(path) && restaurantId !== undefined) await deletePhoto(restaurantId, path);
    }
  }
}

/**
 * Makes a change that can leave photos behind (`before` reads which ones), then deletes those once
 * the owner has their answer. The change never fails or waits for this.
 */
export async function tidyingPhotos<T extends { ok: boolean }>(
  accessToken: string,
  before: Promise<readonly StoredPhoto[]>,
  change: () => Promise<T>,
): Promise<T> {
  const photos = await before.catch(() => []);
  const result = await change();
  if (result.ok && photos.length > 0) {
    after(() =>
      deleteLeftOver(accessToken, photos).catch((error: unknown) =>
        reportServerError(error, 'menu-editor'),
      ),
    );
  }
  return result;
}

const withPhoto = (restaurantId: string, dishes: readonly { photo_path: string | null }[]) =>
  dishes.flatMap(({ photo_path }) =>
    photo_path === null ? [] : [{ restaurant_id: restaurantId, photo_path }],
  );

/** The photos on a draft. */
export async function draftPhotos(accessToken: string, menuId: string): Promise<StoredPhoto[]> {
  const draft = await getDraftMenu(accessToken, menuId);
  if (draft === null) return [];
  return withPhoto(
    draft.restaurant_id,
    draft.sections.flatMap(({ items }) => items),
  );
}

/** The photos on the live menu that publishing this draft writes over, apart from those it keeps. */
export async function replacedPhotos(accessToken: string, menuId: string): Promise<StoredPhoto[]> {
  const draft = await getDraftMenu(accessToken, menuId);
  const liveId = draft?.live_menu_id ?? null;
  const live = liveId === null ? null : await getMenuPreview(accessToken, liveId);
  if (draft === null || live === null) return [];
  const kept = new Set(
    draft.sections.flatMap(({ items }) => items).map(({ photo_path }) => photo_path),
  );
  return withPhoto(
    live.restaurant_id,
    live.menus.flatMap(({ sections }) => sections).flatMap(({ items }) => items),
  ).filter(({ photo_path }) => !kept.has(photo_path));
}
