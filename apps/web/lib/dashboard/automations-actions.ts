'use server';

import {
  type RestaurantAutomations,
  Uuid,
  WelcomeGiftInput,
  WinbackGiftInput,
} from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import { saveBirthdayGift, saveWinbackGift, setReminders } from './automations-api';
import { type AutomationsActionResult, type GivenGift, givenGiftTitle } from './automations-flow';
import { getRestaurantSetup } from './setup-api';

/**
 * The server actions of the gifts given by themselves and the reminders. Each is a public POST endpoint: every
 * input is checked here, Postgres decides who may do what, and none throws to the browser. A
 * change, and a sign-in that ended, bring the page back up to date in the same answer.
 */
async function change(
  run: (accessToken: string) => Promise<RestaurantAutomations | null>,
): Promise<AutomationsActionResult> {
  const result = await answerAs(
    currentSession,
    'automations',
    async (accessToken): Promise<AutomationsActionResult> => {
      const automations = await run(accessToken);
      return automations === null ? NOT_FOUND : { ok: true, automations };
    },
  );
  if (result.ok || result.error !== 'unavailable') refresh();
  return result;
}

const NOT_FOUND = { ok: false, error: 'not_found' } as const;
const INVALID = { ok: false, error: 'invalid' } as const;

/** "Save" in a gift's form, and "Stop" (null). */
async function saveGift<Input extends object>(
  kind: GivenGift,
  schema: z.ZodType<Input>,
  save: (
    accessToken: string,
    restaurantId: string,
    gift: (Input & { title: string }) | null,
  ) => Promise<RestaurantAutomations>,
  restaurantId: unknown,
  gift: unknown,
): Promise<AutomationsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const input = schema.nullable().safeParse(gift);
  if (!restaurant.success) return NOT_FOUND;
  if (!input.success) return INVALID;
  return change(async (accessToken) => {
    if (input.data === null) return save(accessToken, restaurant.data, null);
    // The gift's name comes from the restaurant's, which the browser has no say in.
    const setup = await getRestaurantSetup(accessToken, restaurant.data);
    if (setup === null) return null;
    const title = givenGiftTitle(kind, setup.name);
    return save(accessToken, restaurant.data, { ...input.data, title });
  });
}

export async function saveBirthdayGiftAction(
  restaurantId: unknown,
  gift: unknown,
): Promise<AutomationsActionResult> {
  return saveGift('birthday', WelcomeGiftInput, saveBirthdayGift, restaurantId, gift);
}

export async function saveWinbackGiftAction(
  restaurantId: unknown,
  gift: unknown,
): Promise<AutomationsActionResult> {
  return saveGift('winback', WinbackGiftInput, saveWinbackGift, restaurantId, gift);
}

/** The switch for reminders. */
export async function setRemindersAction(
  restaurantId: unknown,
  enabled: unknown,
): Promise<AutomationsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const on = z.boolean().safeParse(enabled);
  if (!restaurant.success) return NOT_FOUND;
  if (!on.success) return INVALID;
  return change((accessToken) => setReminders(accessToken, restaurant.data, on.data));
}
