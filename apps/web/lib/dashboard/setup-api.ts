import 'server-only';

import type { Database } from '@tekmadev/abar-shared/db';
import {
  type CreateRestaurantInput,
  CreateRestaurantResult,
  RestaurantSetup,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The setup pages' database calls (docs/DATA_MODEL.md, "Creating a restaurant"), as the person
 * signed in: Postgres lets a restaurant's members read and change it, and only the columns that
 * are theirs to change. Failures throw a `UserApiError` (lib/auth/user-api.ts).
 */

/** The columns the setup pages save. Each is checked by its shared schema before it gets here. */
export type SetupChanges = Pick<
  Database['public']['Tables']['restaurants']['Update'],
  | 'name'
  | 'cuisine'
  | 'phone'
  | 'address_line1'
  | 'city'
  | 'region'
  | 'postal_code'
  | 'timezone'
  | 'hours'
  | 'google_review_url'
  | 'logo_path'
  | 'theme'
>;

const COLUMNS = Object.keys(RestaurantSetup.shape).join(',');

/** A draft with the caller as its owner; the same `requestId` answers with the same one. */
export async function createRestaurant(
  accessToken: string,
  input: CreateRestaurantInput,
): Promise<CreateRestaurantResult> {
  const answer = await request('rpc/create_restaurant', accessToken, {
    method: 'POST',
    body: { p_request_id: input.requestId, p_name: input.name, p_timezone: input.timezone },
  });
  return parse(CreateRestaurantResult, answer, 'create_restaurant');
}

/** What the setup pages show of a restaurant, or null when the caller is no member of it. */
export async function getRestaurantSetup(
  accessToken: string,
  restaurantId: string,
): Promise<RestaurantSetup | null> {
  const rows = await request(
    `restaurants?id=eq.${encodeURIComponent(restaurantId)}&select=${COLUMNS}`,
    accessToken,
    { method: 'GET' },
  );
  return parse(z.array(RestaurantSetup).max(1), rows, 'restaurants')[0] ?? null;
}

/** Saves what changed. The restaurant's address on Abar, or null when it is not the caller's. */
export async function saveRestaurantSetup(
  accessToken: string,
  restaurantId: string,
  changes: SetupChanges,
): Promise<string | null> {
  const rows = await request(
    `restaurants?id=eq.${encodeURIComponent(restaurantId)}&select=id,slug`,
    accessToken,
    { method: 'PATCH', body: changes, prefer: 'return=representation' },
  );
  const saved = parse(
    z.array(z.object({ id: Uuid, slug: z.string() })).max(1),
    rows,
    'restaurants',
  );
  return saved[0]?.slug ?? null;
}
