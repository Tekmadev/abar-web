'use server';

import {
  MAX_HALAL_CERTIFIER_LENGTH,
  MAX_RESTAURANT_NAME_LENGTH,
} from '@tekmadev/abar-shared/constants';
import { OrderingInput, Uuid } from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import {
  deleteRestaurant,
  saveHalal,
  saveOrdering,
  setOrderAnyTime,
  setRestaurantPaused,
  signOutScreen,
} from './settings-api';
import { certifierName, type DeleteActionResult, type SettingsActionResult } from './settings-flow';

/**
 * The server actions of the settings page. Each is a public POST endpoint: every input is checked
 * here, Postgres decides who may do what, and none throws to the browser. A change, and a sign-in
 * that ended, bring the page back up to date in the same answer.
 */
async function change(
  run: (accessToken: string) => Promise<SettingsActionResult>,
): Promise<SettingsActionResult> {
  const result = await answerAs(currentSession, 'settings', run);
  if (result.ok || ['signed_out', 'not_found', 'not_open'].includes(result.error)) refresh();
  return result;
}

const NOT_FOUND = { ok: false, error: 'not_found' } as const;

/** "Save" under Ordering. */
export async function saveOrderingAction(
  restaurantId: unknown,
  ordering: unknown,
): Promise<SettingsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const input = OrderingInput.safeParse(ordering);
  if (!restaurant.success) return NOT_FOUND;
  if (!input.success) return { ok: false, error: 'needs_link' };
  return change((accessToken) => saveOrdering(accessToken, restaurant.data, input.data));
}

const Certifier = z
  .string()
  .transform(certifierName)
  .pipe(z.string().max(MAX_HALAL_CERTIFIER_LENGTH));

/** "Our whole menu is halal", with who certified the food, which may stay empty. */
export async function saveHalalAction(
  restaurantId: unknown,
  on: unknown,
  certifiedBy: unknown,
): Promise<SettingsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const name = Certifier.safeParse(certifiedBy);
  // The page sends nothing else.
  if (!restaurant.success || typeof on !== 'boolean' || !name.success) return NOT_FOUND;
  return change((accessToken) =>
    saveHalal(accessToken, restaurant.data, on, on && name.data !== '' ? name.data : null),
  );
}

/** "Close for now", after the question, and "Open again". */
export async function setPausedAction(
  restaurantId: unknown,
  paused: unknown,
): Promise<SettingsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  if (!restaurant.success || typeof paused !== 'boolean') return NOT_FOUND;
  return change((accessToken) => setRestaurantPaused(accessToken, restaurant.data, paused));
}

/** "Take orders at any time", on a test restaurant. */
export async function setOrderAnyTimeAction(
  restaurantId: unknown,
  on: unknown,
): Promise<SettingsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  if (!restaurant.success || typeof on !== 'boolean') return NOT_FOUND;
  return change((accessToken) => setOrderAnyTime(accessToken, restaurant.data, on));
}

/** "Sign out" beside an Orders screen, after the question. */
export async function signOutScreenAction(deviceId: unknown): Promise<SettingsActionResult> {
  const device = Uuid.safeParse(deviceId);
  if (!device.success) return NOT_FOUND;
  return change((accessToken) => signOutScreen(accessToken, device.data));
}

const TypedName = z.string().trim().min(1).max(MAX_RESTAURANT_NAME_LENGTH);

/**
 * "Delete the restaurant", with its name typed. The page is not read again: it is about a
 * restaurant that is gone, and the browser leaves it.
 */
export async function deleteRestaurantAction(
  restaurantId: unknown,
  name: unknown,
): Promise<DeleteActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const typed = TypedName.safeParse(name);
  if (!restaurant.success) return NOT_FOUND;
  if (!typed.success) return { ok: false, error: 'wrong_name' };
  return answerAs<DeleteActionResult>(currentSession, 'settings', (accessToken) =>
    deleteRestaurant(accessToken, restaurant.data, typed.data),
  );
}
