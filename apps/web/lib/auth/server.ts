import 'server-only';

import { cookies, headers } from 'next/headers';

import { refreshSession } from './gotrue';
import {
  decodeSession,
  encodeSession,
  type Session,
  SESSION_COOKIE,
  sessionCookieOptions,
  sessionNeedsRefresh,
} from './session';

/**
 * The diner's session in server code. Pages read it (`readSession`); proxy.ts has already
 * refreshed one about to expire, because a page cannot set cookies. Server actions and route
 * handlers may write it, so they use `currentSession`, which refreshes when needed.
 */

/** The session in this request's cookie, as it is. Null when signed out. */
export async function readSession(): Promise<Session | null> {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

async function host(): Promise<string> {
  return (await headers()).get('host') ?? '';
}

export async function writeSession(session: Session): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions(await host()));
}

export async function clearSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', sessionCookieOptions(await host(), 0));
}

/**
 * For server actions and route handlers: the session, refreshed and saved first when its access
 * token is about to expire. A session that can no longer be refreshed is removed. When Supabase
 * cannot be reached, the old session is kept and returned, so the call that follows decides.
 */
export async function currentSession(): Promise<Session | null> {
  const session = await readSession();
  if (session === null || !sessionNeedsRefresh(session, Date.now())) return session;
  const refreshed = await refreshSession(session.refreshToken);
  if (refreshed.ok) {
    await writeSession(refreshed.value);
    return refreshed.value;
  }
  if (refreshed.error === 'session_expired') {
    await clearSession();
    return null;
  }
  return session;
}
