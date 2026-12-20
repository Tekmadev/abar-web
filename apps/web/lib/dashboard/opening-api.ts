import 'server-only';

import {
  OpeningResult,
  RestaurantOpening,
  type WelcomeGiftInput,
} from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The database calls of the QR codes page and of setup's last steps (docs/DATA_MODEL.md, "Opening
 * a restaurant"), as the owner or manager signed in. Postgres checks that they run the restaurant,
 * and every change answers with what there is now. Failures throw a `UserApiError`.
 */

const change = async (name: string, accessToken: string, body: Record<string, unknown>) =>
  parse(OpeningResult, await request(`rpc/${name}`, accessToken, { method: 'POST', body }), name);

/** What a restaurant still needs, its gift, and its tables with their codes. */
export async function getOpening(
  accessToken: string,
  restaurantId: string,
): Promise<RestaurantOpening> {
  const answer = await request('rpc/get_opening', accessToken, {
    method: 'POST',
    body: { p_restaurant_id: restaurantId },
  });
  return parse(RestaurantOpening, answer, 'get_opening');
}

/** Adds the tables that are not there yet, each with its code. */
export const addTables = (accessToken: string, restaurantId: string, labels: readonly string[]) =>
  change('add_tables', accessToken, { p_restaurant_id: restaurantId, p_labels: labels });

/** A table's new name. Its code stays. */
export const renameTable = (accessToken: string, tableId: string, label: string) =>
  change('rename_table', accessToken, { p_table_id: tableId, p_label: label });

/** Takes a table away: its code stops working. */
export const removeTable = (accessToken: string, tableId: string) =>
  change('remove_table', accessToken, { p_table_id: tableId });

/** The code for the whole restaurant, made once. */
export const addCounterCode = (accessToken: string, restaurantId: string) =>
  change('add_counter_code', accessToken, { p_restaurant_id: restaurantId });

/** The gift for first-time guests, in place of the one there was. */
export const saveWelcomeGift = (
  accessToken: string,
  restaurantId: string,
  gift: WelcomeGiftInput & { title: string },
) => change('save_welcome_gift', accessToken, { p_restaurant_id: restaurantId, p_gift: gift });

/** Lets guests in. */
export const openRestaurant = (accessToken: string, restaurantId: string) =>
  change('open_restaurant', accessToken, { p_restaurant_id: restaurantId });
