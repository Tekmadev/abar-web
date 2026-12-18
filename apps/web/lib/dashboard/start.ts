import 'server-only';

import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';

import { readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { UserApiError } from '@/lib/auth/user-api';
import { getManagedRestaurants } from '@/lib/orders-screen/api';
import { signedInLabel } from '@/lib/orders-screen/flow';
import { reportServerError } from '@/lib/report-server-error';

/** Who is at the dashboard, with what a page of it shows. */
export type DashboardStart<T> =
  | { kind: 'signed_out' }
  /** Signed in with an account that runs no restaurant. */
  | { kind: 'no_restaurant'; signedInAs: string | null }
  /** The database could not be reached, or gave something else than expected. */
  | { kind: 'failed' }
  | {
      kind: 'ready';
      signedInAs: string | null;
      /** The restaurant shown, one of `restaurants`. */
      restaurant: ManagedRestaurant;
      restaurants: ManagedRestaurant[];
      page: T;
    };

/**
 * Starts a dashboard page: the person signed in, the restaurant `slug` names (`?restaurant=`; the
 * first they run when it is none of theirs), and what `load` reads about it as them.
 */
export async function startDashboard<T>(
  slug: string | undefined,
  load: (accessToken: string, restaurantId: string) => Promise<T>,
): Promise<DashboardStart<T>> {
  const session = await readSession();
  const claims = session === null ? null : sessionClaims(session);
  if (session === null || claims === null || claims.isAnonymous) return { kind: 'signed_out' };
  const { accessToken } = session;
  const signedInAs = signedInLabel(claims);
  try {
    const restaurants = await getManagedRestaurants(accessToken);
    const restaurant = restaurants.find((each) => each.slug === slug) ?? restaurants[0];
    if (restaurant === undefined) return { kind: 'no_restaurant', signedInAs };
    const page = await load(accessToken, restaurant.id);
    return { kind: 'ready', signedInAs, restaurant, restaurants, page };
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { kind: 'signed_out' };
    }
    if (!(error instanceof UserApiError && error.failure === 'unavailable')) {
      await reportServerError(error, 'dashboard');
    }
    return { kind: 'failed' };
  }
}
