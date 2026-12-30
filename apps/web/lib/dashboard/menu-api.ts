import 'server-only';

import {
  CurrencyCode,
  type DishAvailability,
  DishAvailabilityResult,
  DraftMenu,
  ManagedMenus,
  MenuChangeResult,
  type MenuChoiceInput,
  type MenuDishInput,
  type MenuOrderInput,
  type MenuSectionInput,
  OpenMenuResult,
  PublishedMenu,
  PublishMenuResult,
  RestaurantProfile,
  ServingWindow,
  type ServingWindowInput,
  TimeZoneName,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { parse, request, UserApiError } from '@/lib/auth/user-api';

/**
 * The menu editor's database calls (docs/DATA_MODEL.md, "Editing and publishing a menu"), as the
 * owner or manager signed in. Postgres checks that they run the restaurant. Failures throw a
 * `UserApiError` (lib/auth/user-api.ts).
 */

const call = (name: string, accessToken: string, body: Record<string, unknown>) =>
  request(`rpc/${name}`, accessToken, { method: 'POST', body });

const only = (column: string, value: string) => `${column}=eq.${encodeURIComponent(value)}`;
const Rows = z.array(z.object({ id: Uuid }));

// Reading

/** The restaurant's menus, live and not. */
export async function getManagedMenus(accessToken: string, restaurantId: string) {
  const answer = await call('get_managed_menus', accessToken, { p_restaurant_id: restaurantId });
  return parse(ManagedMenus, answer, 'get_managed_menus');
}

/** A draft to edit, or null when it was published, thrown away or is not the caller's. */
export async function getDraftMenu(accessToken: string, menuId: string) {
  const answer = await call('get_draft_menu', accessToken, { p_menu_id: menuId });
  return parse(DraftMenu.nullable(), answer, 'get_draft_menu');
}

/** A menu, live or not, as guests would see it. */
export async function getMenuPreview(accessToken: string, menuId: string) {
  const answer = await call('get_menu_preview', accessToken, { p_menu_id: menuId });
  return parse(PublishedMenu.nullable(), answer, 'get_menu_preview');
}

/** The times some sections are served, by name. */
export async function getServingWindows(accessToken: string, restaurantId: string) {
  const rows = await request(
    `availability_windows?${only('restaurant_id', restaurantId)}&select=id,name,days,start_time,end_time&order=name`,
    accessToken,
    { method: 'GET' },
  );
  return parse(z.array(ServingWindow), rows, 'availability_windows');
}

/** What prices and dates are written with. */
const Locale = z.object({ currency: CurrencyCode, timezone: TimeZoneName });
export type RestaurantLocale = z.infer<typeof Locale>;

export async function getRestaurantLocale(
  accessToken: string,
  restaurantId: string,
): Promise<RestaurantLocale> {
  const rows = await request(
    `restaurants?${only('id', restaurantId)}&select=currency,timezone`,
    accessToken,
    { method: 'GET' },
  );
  return parse(z.tuple([Locale]), rows, 'restaurants')[0];
}

/** The restaurant's own page, as the preview of a menu draws it around the dishes. */
const PreviewProfile = RestaurantProfile.omit({ welcome_offer: true, menu_chat: true });

export async function getPreviewProfile(accessToken: string, restaurantId: string) {
  // Every column: one the database does not have yet is then its default, and not an error.
  const rows = await request(`restaurants?${only('id', restaurantId)}&select=*`, accessToken, {
    method: 'GET',
  });
  const [profile] = parse(z.tuple([PreviewProfile]), rows, 'restaurants');
  // The welcome gift has its own page to look at, and nobody orders from a preview.
  return {
    ...profile,
    welcome_offer: null,
    menu_chat: false,
    status: 'draft',
  } satisfies RestaurantProfile;
}

// Menus

export async function createMenu(
  accessToken: string,
  input: { restaurantId: string; menuId: string; name: string },
) {
  const answer = await call('create_menu', accessToken, {
    p_restaurant_id: input.restaurantId,
    p_menu_id: input.menuId,
    p_name: input.name,
  });
  return parse(OpenMenuResult, answer, 'create_menu');
}

/** The draft of a live menu: the one there is, or a fresh copy. */
export async function editMenu(accessToken: string, menuId: string) {
  return parse(
    OpenMenuResult,
    await call('edit_menu', accessToken, { p_menu_id: menuId }),
    'edit_menu',
  );
}

export async function takeDownMenu(accessToken: string, menuId: string) {
  return parse(
    OpenMenuResult,
    await call('take_down_menu', accessToken, { p_menu_id: menuId }),
    'take_down_menu',
  );
}

/** Renames a draft. Guests see the new name once it is published. */
export async function renameMenu(
  accessToken: string,
  menuId: string,
  name: string,
): Promise<MenuChangeResult | { ok: false; error: 'name_taken' }> {
  try {
    const rows = await request(
      `menus?${only('id', menuId)}&status=eq.draft&select=id`,
      accessToken,
      {
        method: 'PATCH',
        body: { name },
        prefer: 'return=representation',
      },
    );
    return parse(Rows, rows, 'menus').length > 0 ? { ok: true } : { ok: false, error: 'no_draft' };
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'taken') {
      return { ok: false, error: 'name_taken' };
    }
    throw error;
  }
}

/**
 * Deletes a draft, a section or a dish. One that is gone already is no problem: that is what was
 * asked for. The database refuses anything on a live menu.
 */
async function remove(table: 'menus' | 'menu_sections' | 'menu_items', id: string, token: string) {
  const draft = table === 'menus' ? '&status=eq.draft' : '';
  await request(`${table}?${only('id', id)}${draft}&select=id`, token, {
    method: 'DELETE',
    prefer: 'return=representation',
  });
  return { ok: true } as const;
}
export const deleteDraft = (accessToken: string, menuId: string) =>
  remove('menus', menuId, accessToken);
export const deleteSection = (accessToken: string, sectionId: string) =>
  remove('menu_sections', sectionId, accessToken);
export const deleteDish = (accessToken: string, dishId: string) =>
  remove('menu_items', dishId, accessToken);

/** Puts the draft in front of guests. `allergensChecked` is the owner's tick. */
export async function publishMenu(accessToken: string, menuId: string, allergensChecked: boolean) {
  const answer = await call('publish_menu', accessToken, {
    p_menu_id: menuId,
    p_allergens_checked: allergensChecked,
  });
  return parse(PublishMenuResult, answer, 'publish_menu');
}

// What is on a draft

/** Every change to a draft answers `{ ok: true }`, or why not. */
async function changeDraft(name: string, accessToken: string, body: Record<string, unknown>) {
  return parse(MenuChangeResult, await call(name, accessToken, body), name);
}

export const saveSection = (accessToken: string, menuId: string, section: MenuSectionInput) =>
  changeDraft('save_menu_section', accessToken, { p_menu_id: menuId, p_section: section });

export const saveDish = (accessToken: string, menuId: string, dish: MenuDishInput) =>
  changeDraft('save_menu_item', accessToken, { p_menu_id: menuId, p_item: dish });

/**
 * Puts a stored photo on a dish of a draft, or takes it off (null). `restaurantId` is the one whose
 * folder the photo is in: a dish never shows another restaurant's. The database refuses a live dish.
 */
export async function setDishPhoto(
  accessToken: string,
  dishId: string,
  photo: { path: string; restaurantId: string } | null,
): Promise<MenuChangeResult> {
  const whose = photo === null ? '' : `&${only('restaurant_id', photo.restaurantId)}`;
  const rows = await request(`menu_items?${only('id', dishId)}${whose}&select=id`, accessToken, {
    method: 'PATCH',
    body: { photo_path: photo?.path ?? null },
    prefer: 'return=representation',
  });
  return parse(Rows, rows, 'menu_items').length > 0
    ? { ok: true }
    : { ok: false, error: 'not_found' };
}

const PhotoRows = z.array(z.object({ restaurant_id: Uuid, photo_path: z.string() }));
export type StoredPhoto = z.infer<typeof PhotoRows>[number];

/** The photos of a dish, or of every dish in a section. */
export async function photosIn(
  accessToken: string,
  place: { dish: string } | { section: string },
): Promise<StoredPhoto[]> {
  const where = 'dish' in place ? only('id', place.dish) : only('section_id', place.section);
  const rows = await request(
    `menu_items?${where}&photo_path=not.is.null&select=restaurant_id,photo_path`,
    accessToken,
    { method: 'GET' },
  );
  return parse(PhotoRows, rows, 'menu_items');
}

/** Which of these photos a dish still has, on any menu: live, draft or put away. */
export async function photosInUse(
  accessToken: string,
  paths: readonly string[],
): Promise<Set<string>> {
  const list = encodeURIComponent(`(${paths.map((path) => `"${path}"`).join(',')})`);
  const rows = await request(
    `menu_items?photo_path=in.${list}&select=restaurant_id,photo_path`,
    accessToken,
    { method: 'GET' },
  );
  return new Set(parse(PhotoRows, rows, 'menu_items').map(({ photo_path }) => photo_path));
}

export const saveChoice = (accessToken: string, menuId: string, choice: MenuChoiceInput) =>
  changeDraft('save_menu_choice', accessToken, { p_menu_id: menuId, p_choice: choice });

export const deleteChoice = (accessToken: string, menuId: string, choiceId: string) =>
  changeDraft('delete_menu_choice', accessToken, { p_menu_id: menuId, p_choice_id: choiceId });

/** The owner agrees with dishes that were read from a file, as they are. */
export const markDishesReviewed = (
  accessToken: string,
  menuId: string,
  dishIds: readonly string[],
) => changeDraft('mark_dishes_reviewed', accessToken, { p_menu_id: menuId, p_item_ids: dishIds });

export const sortMenu = (accessToken: string, menuId: string, order: MenuOrderInput) =>
  changeDraft('sort_menu', accessToken, { p_menu_id: menuId, p_order: order });

// What changes for guests at once

/** "Sold out today" and back, for a live dish or its copy in a draft. */
export async function setDishAvailability(
  accessToken: string,
  dishId: string,
  state: DishAvailability,
) {
  const answer = await call('set_dish_availability', accessToken, {
    p_item_id: dishId,
    p_state: state,
  });
  return parse(DishAvailabilityResult, answer, 'set_dish_availability');
}

/** Adds a time ("Lunch"), or changes the one with this id. */
export async function saveServingWindow(
  accessToken: string,
  restaurantId: string,
  { id, ...times }: ServingWindowInput,
) {
  const path = `availability_windows?${only('id', id)}&${only('restaurant_id', restaurantId)}&select=id`;
  const rows = await request(path, accessToken, {
    method: 'PATCH',
    body: times,
    prefer: 'return=representation',
  });
  if (parse(Rows, rows, 'availability_windows').length > 0) return { ok: true } as const;
  await request('availability_windows', accessToken, {
    method: 'POST',
    body: { id, restaurant_id: restaurantId, ...times },
    prefer: 'return=representation',
  });
  return { ok: true } as const;
}
