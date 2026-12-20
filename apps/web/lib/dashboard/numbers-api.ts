import 'server-only';

import { type NumbersDays, RestaurantNumbers } from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * How a restaurant did in the last 7, 30 or 90 days (docs/DATA_MODEL.md, "The dashboard's
 * numbers"), as the owner or manager signed in. Postgres checks that they run it. Failures throw a
 * `UserApiError`.
 */
export async function getRestaurantNumbers(
  accessToken: string,
  restaurantId: string,
  days: NumbersDays,
): Promise<RestaurantNumbers> {
  const answer = await request('rpc/get_restaurant_numbers', accessToken, {
    method: 'POST',
    body: { p_restaurant_id: restaurantId, p_days: days },
  });
  return parse(RestaurantNumbers, answer, 'get_restaurant_numbers');
}
