import 'server-only';

import {
  DeleteRestaurantResult,
  type OrderingInput,
  SettingsPage,
  SettingsResult,
} from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The settings page's database calls (docs/DATA_MODEL.md, "A restaurant's settings"), as the owner
 * or manager signed in. Postgres checks that they run the restaurant, and every change answers
 * with what there is now. Failures throw a `UserApiError`.
 */

const call = (name: string, accessToken: string, body: Record<string, unknown>) =>
  request(`rpc/${name}`, accessToken, { method: 'POST', body });
const change = async (name: string, accessToken: string, body: Record<string, unknown>) =>
  parse(SettingsResult, await call(name, accessToken, body), name);

/** How guests order, the screens signed in, and what deleting would take from guests. */
export async function getRestaurantSettings(
  accessToken: string,
  restaurantId: string,
): Promise<SettingsPage> {
  const name = 'get_restaurant_settings';
  return parse(
    SettingsPage,
    await call(name, accessToken, { p_restaurant_id: restaurantId }),
    name,
  );
}

/** Whether guests order through Abar, or follow a link. */
export const saveOrdering = (accessToken: string, restaurantId: string, input: OrderingInput) =>
  change('save_ordering', accessToken, {
    p_restaurant_id: restaurantId,
    p_takes_orders: input.takes_orders,
    p_order_url: input.order_url,
  });

/** Says that the whole menu is halal, with who certified it if the owner told, or takes it back. */
export const saveHalal = (
  accessToken: string,
  restaurantId: string,
  on: boolean,
  certifiedBy: string | null,
) =>
  change('save_halal', accessToken, {
    p_restaurant_id: restaurantId,
    p_on: on,
    p_certified_by: certifiedBy,
  });

/** Closes a restaurant for a while, or opens it again. */
export const setRestaurantPaused = (accessToken: string, restaurantId: string, paused: boolean) =>
  change('set_restaurant_paused', accessToken, { p_restaurant_id: restaurantId, p_paused: paused });

/** Whether a test restaurant takes orders outside its hours too. Refused for every other one. */
export const setOrderAnyTime = (accessToken: string, restaurantId: string, on: boolean) =>
  change('set_order_any_time', accessToken, { p_restaurant_id: restaurantId, p_on: on });

/** Signs an Orders screen out from afar. */
export const signOutScreen = (accessToken: string, deviceId: string) =>
  change('sign_out_screen', accessToken, { p_device_id: deviceId });

/** Deletes a restaurant, whose name its owner typed. */
export async function deleteRestaurant(
  accessToken: string,
  restaurantId: string,
  name: string,
): Promise<DeleteRestaurantResult> {
  const answer = await call('delete_restaurant', accessToken, {
    p_restaurant_id: restaurantId,
    p_name: name,
  });
  return parse(DeleteRestaurantResult, answer, 'delete_restaurant');
}
