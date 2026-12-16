import 'server-only';

import { cookies, headers } from 'next/headers';

import { refreshSession } from './gotrue';
import {
  decodeLink,
  encodeLink,
  LINK_COOKIE,
  LINK_SECONDS,
  LINKED_COOKIE,
  LINKED_SECONDS,
  type PendingLink,
} from './link';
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

/** Signs out here; what the last Google link gave (LINKED_COOKIE) goes with the session. */
export async function clearSession(): Promise<void> {
  const jar = await cookies();
  const at = await host();
  jar.set(SESSION_COOKIE, '', sessionCookieOptions(at, 0));
  jar.set(LINKED_COOKIE, '', sessionCookieOptions(at, 0));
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

/** Connecting Google to a phone account in progress (lib/auth/link.ts), or null. */
export async function readLink(): Promise<PendingLink | null> {
  return decodeLink((await cookies()).get(LINK_COOKIE)?.value);
}

export async function writeLink(link: PendingLink): Promise<void> {
  (await cookies()).set(
    LINK_COOKIE,
    encodeLink(link),
    sessionCookieOptions(await host(), LINK_SECONDS),
  );
}

/** Whether the last link connected Google, for a minute after it (LINKED_COOKIE), else null. */
export async function readLinked(): Promise<boolean | null> {
  const value = (await cookies()).get(LINKED_COOKIE)?.value;
  return value === '1' ? true : value === '0' ? false : null;
}

export async function writeLinked(linked: boolean): Promise<void> {
  (await cookies()).set(
    LINKED_COOKIE,
    linked ? '1' : '0',
    sessionCookieOptions(await host(), LINKED_SECONDS),
  );
}

export async function clearLink(): Promise<void> {
  (await cookies()).set(LINK_COOKIE, '', sessionCookieOptions(await host(), 0));
}
