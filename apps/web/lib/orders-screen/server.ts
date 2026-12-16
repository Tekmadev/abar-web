import 'server-only';

import { cookies, headers } from 'next/headers';

import { refreshSession } from '@/lib/auth/gotrue';
import {
  decodeSession,
  encodeSession,
  type Session,
  sessionCookieOptions,
  sessionNeedsRefresh,
} from '@/lib/auth/session';

import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS } from './device-session';

/**
 * The Orders screen's own session in server code, as lib/auth/server.ts does for a person's.
 * Pages read it (`readDevice`) after proxy.ts refreshed it; server actions use `currentDevice`.
 */

export async function readDevice(): Promise<Session | null> {
  return decodeSession((await cookies()).get(DEVICE_COOKIE)?.value);
}

async function host(): Promise<string> {
  return (await headers()).get('host') ?? '';
}

export async function writeDevice(session: Session): Promise<void> {
  (await cookies()).set(
    DEVICE_COOKIE,
    encodeSession(session),
    sessionCookieOptions(await host(), DEVICE_COOKIE_DAYS * 24 * 60 * 60),
  );
}

export async function clearDevice(): Promise<void> {
  (await cookies()).set(DEVICE_COOKIE, '', sessionCookieOptions(await host(), 0));
}

/**
 * For server actions: the screen's session, refreshed and saved first when its access token
 * expires within `minValiditySeconds` (or the usual minute). A session that can no longer be
 * refreshed is removed; when Supabase cannot be reached the old one is kept.
 */
export async function currentDevice(minValiditySeconds = 0): Promise<Session | null> {
  const session = await readDevice();
  if (session === null) return null;
  const now = Date.now();
  const fresh =
    !sessionNeedsRefresh(session, now) &&
    session.expiresAt - minValiditySeconds > Math.floor(now / 1000);
  if (fresh) return session;
  const refreshed = await refreshSession(session.refreshToken);
  if (refreshed.ok) {
    await writeDevice(refreshed.value);
    return refreshed.value;
  }
  if (refreshed.error === 'session_expired') {
    await clearDevice();
    return null;
  }
  return session;
}
