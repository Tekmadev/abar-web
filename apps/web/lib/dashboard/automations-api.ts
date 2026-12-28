import 'server-only';

import {
  RestaurantAutomations,
  type WelcomeGiftInput,
  type WinbackGiftInput,
} from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The database calls for what a restaurant does by itself (docs/DATA_MODEL.md, "Birthday gifts" and
 * "Win-back gifts"), as the owner or manager signed in. Postgres checks that they run the restaurant, and every call
 * answers with what there is now. Failures throw a `UserApiError`.
 */

const call = async (name: string, accessToken: string, body: Record<string, unknown>) =>
  parse(
    RestaurantAutomations,
    await request(`rpc/${name}`, accessToken, { method: 'POST', body }),
    name,
  );

export const getAutomations = (accessToken: string, restaurantId: string) =>
  call('get_automations', accessToken, { p_restaurant_id: restaurantId });

/** The gift guests get for their birthday from now on; null stops it. */
export const saveBirthdayGift = (
  accessToken: string,
  restaurantId: string,
  gift: (WelcomeGiftInput & { title: string }) | null,
) => call('save_birthday_gift', accessToken, { p_restaurant_id: restaurantId, p_gift: gift });

/** The gift guests who stopped coming get from now on; null stops it. */
export const saveWinbackGift = (
  accessToken: string,
  restaurantId: string,
  gift: (WinbackGiftInput & { title: string }) | null,
) => call('save_winback_gift', accessToken, { p_restaurant_id: restaurantId, p_gift: gift });

export const setReminders = (accessToken: string, restaurantId: string, enabled: boolean) =>
  call('set_reminders', accessToken, { p_restaurant_id: restaurantId, p_enabled: enabled });
