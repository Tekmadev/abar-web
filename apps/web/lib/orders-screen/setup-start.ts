import 'server-only';

import { readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { UserApiError } from '@/lib/auth/user-api';
import { reportServerError } from '@/lib/report-server-error';

import { getManagedRestaurants } from './api';
import { type SetupStart, signedInLabel } from './flow';

/** The restaurant picker when an owner or manager is signed in here, else the phone step. */
export async function setupStart(): Promise<SetupStart> {
  const session = await readSession();
  const claims = session === null ? null : sessionClaims(session);
  if (session === null || claims === null || claims.isAnonymous) return { step: 'phone' };
  try {
    const restaurants = await getManagedRestaurants(session.accessToken);
    return { step: 'choose', signedInAs: signedInLabel(claims), restaurants };
  } catch (error) {
    if (!(error instanceof UserApiError)) await reportServerError(error, 'orders-screen');
    return { step: 'phone' };
  }
}
