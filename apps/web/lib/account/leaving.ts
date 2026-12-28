import 'server-only';

import { DELETE_ACCOUNT_PATH } from '@tekmadev/abar-shared/constants';
import { ACCOUNT_DELETION_MINUTES } from '@tekmadev/abar-shared/schemas';
import { cookies, headers } from 'next/headers';

import {
  decodeSession,
  encodeSession,
  type Session,
  sessionCookieOptions,
} from '@/lib/auth/session';

/**
 * The sign-in that deletes an account on `/delete-account`, in an httpOnly cookie of its own. It is
 * for that page alone, for as long as the database takes it as proof. Whoever is signed in on this
 * browser stays so: the number may be another account's, and an order placed here without an
 * account belongs to the session in `abar_session`.
 */
export const LEAVING_COOKIE = 'abar_leaving';

async function options(maxAge: number) {
  const host = (await headers()).get('host') ?? '';
  return { ...sessionCookieOptions(host, maxAge), path: DELETE_ACCOUNT_PATH };
}

export async function readLeaving(): Promise<Session | null> {
  return decodeSession((await cookies()).get(LEAVING_COOKIE)?.value);
}

export async function writeLeaving(session: Session): Promise<void> {
  (await cookies()).set(
    LEAVING_COOKIE,
    encodeSession(session),
    await options(ACCOUNT_DELETION_MINUTES * 60),
  );
}

export async function clearLeaving(): Promise<void> {
  (await cookies()).set(LEAVING_COOKIE, '', await options(0));
}
