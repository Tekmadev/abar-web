import { normalizeHost } from '@/lib/routing/areas';

/**
 * A diner's Supabase Auth session on the web, kept in one httpOnly cookie on abar.food. The
 * browser never sees the tokens: server code reads the cookie and sends the access token to
 * Supabase, where Postgres checks it (row level security and the functions' own checks). The web
 * server never trusts what the token says for anything but display, such as "Signed in as".
 *
 * Pure functions, so proxy.ts (which refreshes a session about to expire), server actions and
 * pages share them.
 */

/** Name of the cookie. Host-only: diner pages live on abar.food itself, not its subdomains. */
export const SESSION_COOKIE = 'abar_session';

/** How long the browser keeps the cookie. Signing in again after a month is fine for diners. */
export const SESSION_COOKIE_DAYS = 30;

/** Refresh this long before the access token expires, so a page never sends a stale one. */
export const REFRESH_MARGIN_SECONDS = 60;

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** When the access token expires, in seconds since 1970 (Supabase's `expires_at`). */
  expiresAt: number;
}

/** What the access token says about the diner, read without checking it: for display only. */
export interface SessionClaims {
  userId: string;
  /** E.164 without the plus, as Supabase stores it, or null before a phone is confirmed. */
  phone: string | null;
  email: string | null;
  isAnonymous: boolean;
  /** The name a sign-in provider gave (Google's full name), if any. */
  providerName: string | null;
}

function toBase64Url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function fromBase64Url(text: string): string {
  return Buffer.from(text, 'base64url').toString('utf8');
}

/** The cookie's value: the two tokens and the expiry, as base64url JSON. */
export function encodeSession(session: Session): string {
  return toBase64Url(
    JSON.stringify([session.accessToken, session.refreshToken, session.expiresAt]),
  );
}

/** The session in a cookie, or null for anything that is not one. */
export function decodeSession(value: string | undefined): Session | null {
  if (value === undefined || value === '' || value.length > 8192) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 3) return null;
  const [accessToken, refreshToken, expiresAt] = parsed as unknown[];
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresAt !== 'number' ||
    accessToken.split('.').length !== 3 ||
    refreshToken === '' ||
    !Number.isFinite(expiresAt)
  ) {
    return null;
  }
  return { accessToken, refreshToken, expiresAt };
}

/** True when the access token expires within the margin (or already has). */
export function sessionNeedsRefresh(session: Session, nowMs: number): boolean {
  return session.expiresAt - REFRESH_MARGIN_SECONDS <= Math.floor(nowMs / 1000);
}

function stringClaim(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** The access token's claims, unchecked, or null when it is not a readable JWT. */
export function sessionClaims(session: Session): SessionClaims | null {
  const payload = session.accessToken.split('.')[1];
  if (payload === undefined) return null;
  let claims: unknown;
  try {
    claims = JSON.parse(fromBase64Url(payload));
  } catch {
    return null;
  }
  if (typeof claims !== 'object' || claims === null) return null;
  const record = claims as Record<string, unknown>;
  const userId = stringClaim(record.sub);
  if (userId === null) return null;
  const metadata =
    typeof record.user_metadata === 'object' && record.user_metadata !== null
      ? (record.user_metadata as Record<string, unknown>)
      : {};
  return {
    userId,
    phone: stringClaim(record.phone),
    email: stringClaim(record.email),
    isAnonymous: record.is_anonymous === true,
    providerName:
      stringClaim(metadata.given_name) ??
      stringClaim(metadata.full_name) ??
      stringClaim(metadata.name),
  };
}

/** The first word of a provider's name, to start the first-name field with. */
export function firstNameFrom(name: string | null): string {
  return name?.split(/\s+/)[0]?.slice(0, 60) ?? '';
}

function isLocalHost(host: string): boolean {
  return (
    host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]'
  );
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
}

/**
 * httpOnly, so page scripts cannot read the tokens; `lax`, so following a link to abar.food keeps
 * the diner signed in, while other sites cannot post forms with it. `maxAge` 0 deletes it.
 */
export function sessionCookieOptions(
  host: string,
  maxAge: number = SESSION_COOKIE_DAYS * 24 * 60 * 60,
): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: !isLocalHost(normalizeHost(host)),
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}
