import 'server-only';

import type {
  ManagedRestaurant,
  RestaurantOpening,
  RestaurantSetup,
} from '@tekmadev/abar-shared/schemas';

import { readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { UserApiError } from '@/lib/auth/user-api';
import { getManagedRestaurants } from '@/lib/orders-screen/api';
import { reportServerError } from '@/lib/report-server-error';

import { getOpening } from './opening-api';
import { getRestaurantSetup } from './setup-api';

/** Who is at the setup pages, and what they are setting up. */
export type SetupStart =
  | { kind: 'signed_out' }
  | { kind: 'failed' }
  | {
      kind: 'ready';
      /** Null before there is a restaurant. */
      restaurant: ManagedRestaurant | null;
      setup: RestaurantSetup | null;
      /** What it needs to open. Null also when it could not be read: the first steps do without. */
      opening: RestaurantOpening | null;
    };

/**
 * Starts the setup pages: the restaurant `slug` names when the person runs it, else the one they
 * have not finished, else a new one.
 */
export async function startSetup(slug: string | undefined): Promise<SetupStart> {
  const session = await readSession();
  const claims = session === null ? null : sessionClaims(session);
  if (session === null || claims === null || claims.isAnonymous) return { kind: 'signed_out' };
  try {
    const restaurants = await getManagedRestaurants(session.accessToken);
    const restaurant =
      restaurants.find((each) => each.slug === slug) ??
      restaurants.find((each) => each.status === 'draft' && each.role === 'owner') ??
      null;
    if (restaurant === null) return { kind: 'ready', restaurant, setup: null, opening: null };
    const [setup, opening] = await Promise.all([
      getRestaurantSetup(session.accessToken, restaurant.id),
      getOpening(session.accessToken, restaurant.id).catch((error: unknown) => {
        if (error instanceof UserApiError && error.failure === 'unavailable') return null;
        throw error;
      }),
    ]);
    return setup === null ? { kind: 'failed' } : { kind: 'ready', restaurant, setup, opening };
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { kind: 'signed_out' };
    }
    if (!(error instanceof UserApiError && error.failure === 'unavailable')) {
      await reportServerError(error, 'setup');
    }
    return { kind: 'failed' };
  }
}
