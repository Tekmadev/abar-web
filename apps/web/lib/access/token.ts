import { createHmac, timingSafeEqual } from 'node:crypto';

import { normalizeHost } from '@/lib/routing/areas';

import { TEAM_ACCESS_DAYS } from './state';

/**
 * Team access before launch: the Abar team enters a code at /access, and gets a signed cookie
 * that lets proxy.ts show them the whole site while everyone else sees the opening-soon page.
 * Pure functions on Node's crypto, so proxy.ts (Node runtime) and the server action share them.
 *
 * The cookie holds only a version, an expiry and a signature: no name, no code, nothing about
 * the person. It is signed with a key derived from both the secret and the code, so changing
 * either one signs every device out. The secret is long and random, so a forged cookie cannot be
 * guessed, and the code alone (rate limited at /access) never verifies a cookie.
 */

/** Name of the cookie. Not `__Host-`: on abar.food it is shared with the dashboard and orders hosts. */
export const TEAM_ACCESS_COOKIE = 'abar_team_access';

const DAY_SECONDS = 24 * 60 * 60;
const VERSION = 'v1';

export interface TeamAccessConfig {
  /** ABAR_TEAM_ACCESS_CODE, trimmed. */
  code: string;
  /** ABAR_TEAM_ACCESS_SECRET. */
  secret: string;
}

/** HMAC-SHA256 of `text` with `key`. */
function hmac(key: string | Buffer, text: string): Buffer {
  return createHmac('sha256', key).update(text).digest();
}

/** The key that signs cookies: it changes when the secret or the code changes. */
function signingKey({ code, secret }: TeamAccessConfig): Buffer {
  return hmac(secret, `abar-team-access-cookie\u0000${code}`);
}

function signature(config: TeamAccessConfig, expiresAt: number): string {
  return hmac(signingKey(config), `${VERSION}.${String(expiresAt)}`).toString('base64url');
}

/**
 * True when `input` is the code. Both sides go through an HMAC first, so the comparison takes
 * the same time whatever was typed and however long it is.
 */
export function teamAccessCodeMatches(input: string, config: TeamAccessConfig): boolean {
  const typed = hmac(config.secret, `abar-team-access-code\u0000${input.trim()}`);
  const expected = hmac(config.secret, `abar-team-access-code\u0000${config.code}`);
  return timingSafeEqual(typed, expected);
}

/** The cookie's value for access that ends at `expiresAt` (seconds since 1970). */
export function signTeamAccess(config: TeamAccessConfig, expiresAt: number): string {
  return `${VERSION}.${String(expiresAt)}.${signature(config, expiresAt)}`;
}

/** The cookie's value for access from `now` (milliseconds) for TEAM_ACCESS_DAYS. */
export function newTeamAccess(config: TeamAccessConfig, now: number): string {
  return signTeamAccess(config, Math.floor(now / 1000) + TEAM_ACCESS_DAYS * DAY_SECONDS);
}

/**
 * When the access in this cookie ends (seconds since 1970), or `undefined` when it gives no
 * access: missing, malformed, signed with another key, expired, or ending further ahead than any
 * cookie this code makes.
 */
export function verifyTeamAccess(
  value: string | undefined,
  config: TeamAccessConfig,
  now: number,
): number | undefined {
  if (value === undefined || value.length > 128) return undefined;
  const parts = value.split('.');
  if (parts.length !== 3) return undefined;
  const [version, expiry = '', given = ''] = parts;
  if (version !== VERSION || !/^\d{1,12}$/.test(expiry)) return undefined;

  const expiresAt = Number(expiry);
  const nowSeconds = Math.floor(now / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + (TEAM_ACCESS_DAYS + 1) * DAY_SECONDS) {
    return undefined;
  }

  const expected = Buffer.from(signature(config, expiresAt), 'base64url');
  const actual = Buffer.from(given, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  return expiresAt;
}

/** Local hosts are plain http in development and e2e, where a Secure cookie may not stick. */
function isLocalHost(host: string): boolean {
  return (
    host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]'
  );
}

export interface TeamAccessCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  /** Seconds. 0 removes the cookie. */
  maxAge: number;
  /** Set on the production site, so the dashboard and orders hosts get the cookie too. */
  domain?: string;
}

/**
 * The cookie's attributes for a request to `host`. On `abar.food` and its subdomains the cookie
 * belongs to the root domain, so one entry of the code covers `dashboard.` and `orders.` too.
 * Elsewhere (previews, local) it stays on the host it was set on.
 */
export function teamAccessCookieOptions(
  host: string,
  rootDomain: string,
  maxAge: number = TEAM_ACCESS_DAYS * DAY_SECONDS,
): TeamAccessCookieOptions {
  const name = normalizeHost(host);
  const root = normalizeHost(rootDomain);
  const onRoot = name === root || name.endsWith(`.${root}`);
  return {
    httpOnly: true,
    secure: !isLocalHost(name),
    sameSite: 'lax',
    path: '/',
    maxAge,
    ...(onRoot ? { domain: root } : {}),
  };
}
