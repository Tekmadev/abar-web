'use server';

import { MAX_MENU_DISHES } from '@tekmadev/abar-shared/menu-limits';
import {
  DishAvailability,
  MenuChoiceInput,
  MenuDishInput,
  MenuName,
  MenuOrderInput,
  MenuSectionInput,
  ServingWindowInput,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';
import { getManagedRestaurants } from '@/lib/orders-screen/api';
import { reportServerError } from '@/lib/report-server-error';

import { MediaStoreError } from './media-store';
import {
  createMenu,
  deleteChoice,
  deleteDish,
  deleteDraft,
  deleteSection,
  editMenu,
  markDishesReviewed,
  photosIn,
  publishMenu,
  renameMenu,
  saveChoice,
  saveDish,
  saveSection,
  saveServingWindow,
  setDishAvailability,
  setDishPhoto,
  sortMenu,
  takeDownMenu,
} from './menu-api';
import type {
  MenuActionResult,
  OpenMenuActionResult,
  PublishActionResult,
  UploadPhotoResult,
} from './menu-flow';
import { makePhoto, photoRestaurant, storePhoto } from './photo';
import { PHOTO_MAX_BYTES } from './photo-limits';
import { draftPhotos, replacedPhotos, tidyingPhotos } from './photo-tidy';

/**
 * The server actions of the Menu pages. Each is a public POST endpoint: every input is checked
 * here, Postgres decides who may do what, and none throws to the browser. A change brings the page
 * back up to date in the same answer (`refresh`). A sign-in that ended does not: the page would go
 * away with what the owner typed, and they can sign in on another tab and save again.
 */

const run = <T>(call: (accessToken: string) => Promise<T>) =>
  answerAs(currentSession, 'menu-editor', call);

async function change<T extends { ok: true } | { ok: false; error: string }>(
  call: (accessToken: string) => Promise<T>,
) {
  const result = await run(call);
  if (result.ok || result.error === 'not_found' || result.error === 'no_draft') refresh();
  return result;
}

/** Runs `call` with an id and a checked input, or says what is wrong with them. */
async function checked<Schema extends z.ZodType>(
  menuId: unknown,
  schema: Schema,
  input: unknown,
  call: (accessToken: string, menuId: string, input: z.output<Schema>) => Promise<MenuActionResult>,
): Promise<MenuActionResult> {
  const menu = Uuid.safeParse(menuId);
  const value = schema.safeParse(input);
  if (!menu.success) return { ok: false, error: 'not_found' };
  if (!value.success) return { ok: false, error: 'invalid' };
  return change((accessToken) => call(accessToken, menu.data, value.data));
}

// Menus

/** "Start your menu" and "Add a menu". The page makes `menuId` and keeps it for retries. */
export async function createMenuAction(
  restaurantId: unknown,
  menuId: unknown,
  name: unknown,
): Promise<OpenMenuActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const menu = Uuid.safeParse(menuId);
  const called = MenuName.safeParse(name);
  if (!restaurant.success || !menu.success) return { ok: false, error: 'not_found' };
  if (!called.success) return { ok: false, error: 'invalid' };
  return run((accessToken) =>
    createMenu(accessToken, {
      restaurantId: restaurant.data,
      menuId: menu.data,
      name: called.data,
    }),
  );
}

/** "Edit menu" on a live menu: the draft to open. */
export async function editMenuAction(menuId: unknown): Promise<OpenMenuActionResult> {
  const menu = Uuid.safeParse(menuId);
  if (!menu.success) return { ok: false, error: 'not_found' };
  return run((accessToken) => editMenu(accessToken, menu.data));
}

export async function takeDownMenuAction(menuId: unknown): Promise<OpenMenuActionResult> {
  const menu = Uuid.safeParse(menuId);
  if (!menu.success) return { ok: false, error: 'not_found' };
  return change((accessToken) => takeDownMenu(accessToken, menu.data));
}

export async function renameMenuAction(
  menuId: unknown,
  name: unknown,
): Promise<MenuActionResult | { ok: false; error: 'name_taken' }> {
  const menu = Uuid.safeParse(menuId);
  const called = MenuName.safeParse(name);
  if (!menu.success) return { ok: false, error: 'not_found' };
  if (!called.success) return { ok: false, error: 'invalid' };
  return change((accessToken) => renameMenu(accessToken, menu.data, called.data));
}

/** "Throw away changes", and "Delete" for a menu that was never live. */
export async function deleteDraftAction(menuId: unknown): Promise<MenuActionResult> {
  return checked(menuId, Uuid, menuId, (accessToken, id) =>
    tidyingPhotos(accessToken, draftPhotos(accessToken, id), () => deleteDraft(accessToken, id)),
  );
}

/** The page leaves for the list of menus when this works, so it is not read again here. */
export async function publishMenuAction(
  menuId: unknown,
  allergensChecked: unknown,
): Promise<PublishActionResult> {
  const menu = Uuid.safeParse(menuId);
  if (!menu.success) return { ok: false, error: 'no_draft' };
  return run((accessToken) =>
    tidyingPhotos(accessToken, replacedPhotos(accessToken, menu.data), () =>
      publishMenu(accessToken, menu.data, allergensChecked === true),
    ),
  );
}

// What is on a draft

export async function saveSectionAction(
  menuId: unknown,
  section: unknown,
): Promise<MenuActionResult> {
  return checked(menuId, MenuSectionInput, section, saveSection);
}

export async function deleteSectionAction(sectionId: unknown): Promise<MenuActionResult> {
  return checked(sectionId, Uuid, sectionId, (accessToken, id) =>
    tidyingPhotos(accessToken, photosIn(accessToken, { section: id }), () =>
      deleteSection(accessToken, id),
    ),
  );
}

/** `photoPath`: the photo to put on the dish, or null for none. Left out, its photo stays. */
export async function saveDishAction(
  menuId: unknown,
  dish: unknown,
  photoPath?: unknown,
): Promise<MenuActionResult> {
  if (photoPath === undefined) return checked(menuId, MenuDishInput, dish, saveDish);
  const path = z.string().nullable().safeParse(photoPath).data;
  const restaurantId = typeof path === 'string' ? photoRestaurant(path) : null;
  if (path === undefined || (path !== null && restaurantId === null)) {
    return { ok: false, error: 'invalid' };
  }
  const photo = path === null || restaurantId === null ? null : { path, restaurantId };
  return checked(menuId, MenuDishInput, dish, async (accessToken, menu, input) => {
    const saved = await saveDish(accessToken, menu, input);
    if (!saved.ok) return saved;
    return tidyingPhotos(accessToken, photosIn(accessToken, { dish: input.id }), () =>
      setDishPhoto(accessToken, input.id, photo),
    );
  });
}

/** "Looks right": dishes read from a file that the owner looked at. */
export async function markDishesReviewedAction(
  menuId: unknown,
  dishIds: unknown,
): Promise<MenuActionResult> {
  return checked(menuId, z.array(Uuid).min(1).max(MAX_MENU_DISHES), dishIds, markDishesReviewed);
}

/** Stores a photo, as the part of it the browser cut out (`photo`), to put on a dish. */
export async function uploadDishPhotoAction(
  restaurantId: unknown,
  form: unknown,
): Promise<UploadPhotoResult> {
  const id = Uuid.safeParse(restaurantId);
  const file = form instanceof FormData ? form.get('photo') : null;
  if (!id.success) return { ok: false, error: 'not_found' };
  if (!(file instanceof Blob) || file.size === 0 || file.size > PHOTO_MAX_BYTES) {
    return { ok: false, error: 'not_an_image' };
  }
  return answerAs<UploadPhotoResult>(currentSession, 'menu-editor', async (accessToken) => {
    // Storing takes the secret key, which Postgres does not look over: so first, whose it is.
    const restaurants = await getManagedRestaurants(accessToken);
    if (!restaurants.some((restaurant) => restaurant.id === id.data)) {
      return { ok: false, error: 'not_found' };
    }
    const photo = await makePhoto(new Uint8Array(await file.arrayBuffer()));
    if (!photo.ok) return photo;
    try {
      return { ok: true, photoPath: await storePhoto(id.data, photo) };
    } catch (error) {
      if (!(error instanceof MediaStoreError)) throw error;
      after(() => reportServerError(error, 'menu-editor'));
      return { ok: false, error: 'unavailable' };
    }
  });
}

export async function deleteDishAction(dishId: unknown): Promise<MenuActionResult> {
  return checked(dishId, Uuid, dishId, (accessToken, id) =>
    tidyingPhotos(accessToken, photosIn(accessToken, { dish: id }), () =>
      deleteDish(accessToken, id),
    ),
  );
}

export async function saveChoiceAction(
  menuId: unknown,
  choice: unknown,
): Promise<MenuActionResult> {
  return checked(menuId, MenuChoiceInput, choice, saveChoice);
}

export async function deleteChoiceAction(
  menuId: unknown,
  choiceId: unknown,
): Promise<MenuActionResult> {
  return checked(menuId, Uuid, choiceId, deleteChoice);
}

export async function sortMenuAction(menuId: unknown, order: unknown): Promise<MenuActionResult> {
  return checked(menuId, MenuOrderInput, order, sortMenu);
}

// What changes for guests at once

/** "Sold out today" and back. */
export async function setDishAvailabilityAction(
  dishId: unknown,
  state: unknown,
): Promise<MenuActionResult> {
  return checked(dishId, DishAvailability, state, setDishAvailability);
}

/** A time some sections are served: a new one, or a change to the one with its id. */
export async function saveServingWindowAction(
  restaurantId: unknown,
  window: unknown,
): Promise<MenuActionResult> {
  return checked(restaurantId, ServingWindowInput, window, saveServingWindow);
}
