'use server';

import { type RestaurantAutomations, Uuid, WelcomeGiftInput } from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import { saveBirthdayGift, setReminders } from './automations-api';
import { type AutomationsActionResult, birthdayGiftTitle } from './automations-flow';
import { getRestaurantSetup } from './setup-api';

/**
 * The server actions of the birthday gift and the reminders. Each is a public POST endpoint: every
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

/** "Save" in the birthday gift's form, and "Stop" (null). */
export async function saveBirthdayGiftAction(
  restaurantId: unknown,
  gift: unknown,
): Promise<AutomationsActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const input = WelcomeGiftInput.nullable().safeParse(gift);
  if (!restaurant.success) return NOT_FOUND;
  if (!input.success) return INVALID;
  return change(async (accessToken) => {
    if (input.data === null) return saveBirthdayGift(accessToken, restaurant.data, null);
    // The gift's name comes from the restaurant's, which the browser has no say in.
    const setup = await getRestaurantSetup(accessToken, restaurant.data);
    if (setup === null) return null;
    return saveBirthdayGift(accessToken, restaurant.data, {
      ...input.data,
      title: birthdayGiftTitle(setup.name),
    });
  });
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
