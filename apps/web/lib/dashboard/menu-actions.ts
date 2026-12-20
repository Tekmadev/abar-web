'use server';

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
import type { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import {
  createMenu,
  deleteChoice,
  deleteDish,
  deleteDraft,
  deleteSection,
  editMenu,
  publishMenu,
  renameMenu,
  saveChoice,
  saveDish,
  saveSection,
  saveServingWindow,
  setDishAvailability,
  sortMenu,
  takeDownMenu,
} from './menu-api';
import type { MenuActionResult, OpenMenuActionResult, PublishActionResult } from './menu-flow';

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
  return checked(menuId, Uuid, menuId, deleteDraft);
}

/** The page leaves for the list of menus when this works, so it is not read again here. */
export async function publishMenuAction(
  menuId: unknown,
  allergensChecked: unknown,
): Promise<PublishActionResult> {
  const menu = Uuid.safeParse(menuId);
  if (!menu.success) return { ok: false, error: 'no_draft' };
  return run((accessToken) => publishMenu(accessToken, menu.data, allergensChecked === true));
}

// What is on a draft

export async function saveSectionAction(
  menuId: unknown,
  section: unknown,
): Promise<MenuActionResult> {
  return checked(menuId, MenuSectionInput, section, saveSection);
}

export async function deleteSectionAction(sectionId: unknown): Promise<MenuActionResult> {
  return checked(sectionId, Uuid, sectionId, deleteSection);
}

export async function saveDishAction(menuId: unknown, dish: unknown): Promise<MenuActionResult> {
  return checked(menuId, MenuDishInput, dish, saveDish);
}

export async function deleteDishAction(dishId: unknown): Promise<MenuActionResult> {
  return checked(dishId, Uuid, dishId, deleteDish);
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
