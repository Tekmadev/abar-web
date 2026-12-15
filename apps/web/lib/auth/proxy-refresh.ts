import { refreshSession } from './gotrue';
import { decodeSession, encodeSession, SESSION_COOKIE, sessionNeedsRefresh } from './session';

/** What proxy.ts does with the diner's session cookie on a request. */
export type SessionCookieChange =
  /** Nothing: no session, or one that is still fresh. */
  | { kind: 'keep' }
  /** A refreshed session: give it to the page and save it in the browser. */
  | { kind: 'set'; value: string }
  /** The session cannot be refreshed any more: remove it. */
  | { kind: 'clear' };

/**
 * Pages cannot set cookies, so proxy.ts refreshes a session whose access token is about to
 * expire before the page reads it. When Supabase cannot be reached the cookie is kept: the page
 * then reads the diner as signed out for this request, and the next request tries again.
 */
export async function sessionCookieChange(
  cookieValue: string | undefined,
  nowMs: number,
): Promise<SessionCookieChange> {
  if (cookieValue === undefined) return { kind: 'keep' };
  const session = decodeSession(cookieValue);
  if (session === null) return { kind: 'clear' };
  if (!sessionNeedsRefresh(session, nowMs)) return { kind: 'keep' };
  const refreshed = await refreshSession(session.refreshToken);
  if (refreshed.ok) return { kind: 'set', value: encodeSession(refreshed.value) };
  return refreshed.error === 'session_expired' ? { kind: 'clear' } : { kind: 'keep' };
}

export { SESSION_COOKIE };
