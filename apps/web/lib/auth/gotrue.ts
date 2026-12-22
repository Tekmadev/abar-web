import { publicEnv } from '@/lib/env/public';

import type { Session } from './session';

/**
 * Supabase Auth (GoTrue) over its REST API, from server code only: sending and checking texted
 * codes, Google's PKCE exchange, refreshing and ending sessions. No supabase-js, so diner pages
 * load none of it. The publishable key goes in the `apikey` header; a call that passes the
 * diner's address to Supabase uses the secret key instead (lib/auth/codes.ts), which is why this
 * module takes the key from its caller when one is given.
 *
 * Every call answers `{ ok: true, value }` or `{ ok: false, error }` with one of the reasons
 * below; none throws.
 */

/** Why an Auth call did not work, in the words the screens use (`signInError.*` and more). */
export type AuthError =
  | 'invalid_phone'
  | 'invalid_code'
  | 'too_many_attempts'
  | 'sms_failed'
  /** The check against robots did not pass (lib/auth/robot-check.ts), or Supabase's own did not. */
  | 'robot_check'
  /** The number already belongs to another account (adding a phone after Google). */
  | 'phone_exists'
  /** The session is gone: signed out elsewhere, or the refresh token was used up. */
  | 'session_expired'
  /** Supabase could not be reached, is not set up, or answered something unexpected. */
  | 'unavailable';

export type AuthResult<T> = { ok: true; value: T } | { ok: false; error: AuthError };

/** How long a diner waits for Supabase Auth before seeing "try again later". */
export const AUTH_TIMEOUT_MS = 10_000;

export interface AuthCallOptions {
  /** The key for the `apikey` header; the publishable key when left out. */
  apiKey?: string;
  /** The diner's address, for Supabase's limits (needs the secret key as `apiKey`). */
  forwardedFor?: string;
}

interface RawAnswer {
  status: number;
  body: Record<string, unknown>;
}

function authBase(): { url: string; key: string } | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url === undefined || key === undefined) return null;
  return { url: `${url.replace(/\/+$/, '')}/auth/v1`, key };
}

async function call(
  path: string,
  init: { method: 'GET' | 'POST' | 'PUT'; body?: unknown; accessToken?: string },
  options: AuthCallOptions = {},
): Promise<RawAnswer | null> {
  const base = authBase();
  if (base === null) return null;
  const headers: Record<string, string> = {
    apikey: options.apiKey ?? base.key,
    accept: 'application/json',
  };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.accessToken !== undefined) headers.authorization = `Bearer ${init.accessToken}`;
  if (options.forwardedFor !== undefined) headers['sb-forwarded-for'] = options.forwardedFor;
  try {
    const response = await fetch(`${base.url}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });
    const text = await response.text();
    let body: unknown = {};
    if (text !== '') {
      try {
        body = JSON.parse(text);
      } catch {
        body = {};
      }
    }
    return {
      status: response.status,
      body: typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {},
    };
  } catch {
    return null;
  }
}

/** The machine-readable reason in an Auth error answer (`error_code`, or `code` on older ones). */
function errorCode(body: Record<string, unknown>): string {
  for (const key of ['error_code', 'code', 'error']) {
    const value = body[key];
    if (typeof value === 'string') return value;
  }
  return '';
}

/**
 * Supabase's answer as one of our reasons. `context` says what was being sent, because Supabase
 * answers a wrong code and a malformed number with the same `validation_failed`.
 */
export function authErrorFor(
  answer: RawAnswer | null,
  context: 'send' | 'verify' | 'session',
): AuthError {
  if (answer === null) return 'unavailable';
  const code = errorCode(answer.body);
  if (answer.status === 429 || code.startsWith('over_')) return 'too_many_attempts';
  switch (code) {
    case 'sms_send_failed':
      return 'sms_failed';
    case 'captcha_failed':
      return 'robot_check';
    case 'phone_exists':
    case 'user_already_exists':
      return 'phone_exists';
    case 'otp_expired':
    case 'invalid_credentials':
      return 'invalid_code';
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'session_not_found':
    case 'session_expired':
    case 'bad_jwt':
    case 'user_not_found':
    case 'flow_state_not_found':
    case 'flow_state_expired':
    case 'bad_code_verifier':
      return 'session_expired';
    case 'validation_failed':
      return context === 'verify' ? 'invalid_code' : 'invalid_phone';
    default:
      break;
  }
  if (context === 'verify' && (answer.status === 400 || answer.status === 403)) {
    return 'invalid_code';
  }
  if (context === 'session' && (answer.status === 400 || answer.status === 401)) {
    return 'session_expired';
  }
  return 'unavailable';
}

/** A session from Supabase's token answer, or null when it is not one. */
export function sessionFromAnswer(body: Record<string, unknown>, nowMs: number): Session | null {
  const { access_token: accessToken, refresh_token: refreshToken } = body;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') return null;
  if (accessToken === '' || refreshToken === '') return null;
  const expiresAt =
    typeof body.expires_at === 'number'
      ? body.expires_at
      : Math.floor(nowMs / 1000) + (typeof body.expires_in === 'number' ? body.expires_in : 0);
  return { accessToken, refreshToken, expiresAt };
}

function sessionResult(
  answer: RawAnswer | null,
  context: 'verify' | 'session',
): AuthResult<Session> {
  if (answer === null || answer.status < 200 || answer.status >= 300) {
    return { ok: false, error: authErrorFor(answer, context) };
  }
  const session = sessionFromAnswer(answer.body, Date.now());
  return session === null ? { ok: false, error: 'unavailable' } : { ok: true, value: session };
}

/** `phone` is E.164 (`+14165550123`). */
export async function sendPhoneCode(
  phone: string,
  options?: AuthCallOptions,
): Promise<AuthResult<null>> {
  const answer = await call(
    '/otp',
    { method: 'POST', body: { phone, create_user: true, channel: 'sms' } },
    options,
  );
  if (answer !== null && answer.status >= 200 && answer.status < 300) {
    return { ok: true, value: null };
  }
  return { ok: false, error: authErrorFor(answer, 'send') };
}

/**
 * Checks a texted code. `sms` signs in (or up) with the number; `phone_change` confirms the number
 * a signed-in account (Google) asked to add, and answers with its updated session.
 */
export async function verifyPhoneCode(
  phone: string,
  code: string,
  type: 'sms' | 'phone_change',
  options?: AuthCallOptions,
): Promise<AuthResult<Session>> {
  const answer = await call(
    '/verify',
    { method: 'POST', body: { type, phone, token: code } },
    options,
  );
  return sessionResult(answer, 'verify');
}

/** Texts a code to add `phone` to a signed-in account (one that signed in with Google). */
export async function requestPhoneChange(
  accessToken: string,
  phone: string,
  options?: AuthCallOptions,
): Promise<AuthResult<null>> {
  const answer = await call('/user', { method: 'PUT', body: { phone }, accessToken }, options);
  if (answer !== null && answer.status >= 200 && answer.status < 300) {
    return { ok: true, value: null };
  }
  return { ok: false, error: authErrorFor(answer, 'send') };
}

/**
 * Starts an anonymous session (Supabase's anonymous sign-in): a diner can order before they have
 * an account. Signing in with a number later takes its orders over with a merge ticket.
 */
export async function signInAnonymously(options?: AuthCallOptions): Promise<AuthResult<Session>> {
  const answer = await call('/signup', { method: 'POST', body: { data: {} } }, options);
  // Supabase answers 422 when anonymous sign-ins are off: the site cannot take orders then.
  if (answer?.status === 422) return { ok: false, error: 'unavailable' };
  return sessionResult(answer, 'session');
}

export async function refreshSession(refreshToken: string): Promise<AuthResult<Session>> {
  const answer = await call('/token?grant_type=refresh_token', {
    method: 'POST',
    body: { refresh_token: refreshToken },
  });
  return sessionResult(answer, 'session');
}

/** Google's sign-in comes back with a code; this swaps it, with the PKCE verifier, for a session. */
export async function exchangeAuthCode(
  authCode: string,
  codeVerifier: string,
): Promise<AuthResult<Session>> {
  const answer = await call('/token?grant_type=pkce', {
    method: 'POST',
    body: { auth_code: authCode, code_verifier: codeVerifier },
  });
  return sessionResult(answer, 'session');
}

/** Ends this session on Supabase (other devices stay signed in). Best effort. */
export async function endSession(accessToken: string): Promise<void> {
  await call('/logout?scope=local', { method: 'POST', accessToken });
}

/**
 * Where to send the browser to sign in with Google: Supabase's authorize page, which returns to
 * `redirectTo` with `?code=`. Null when Supabase is not set up for this build.
 */
export function googleAuthorizeUrl(redirectTo: string, codeChallenge: string): string | null {
  const base = authBase();
  if (base === null) return null;
  const url = new URL(`${base.url}/authorize`);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirectTo);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 's256');
  return url.toString();
}
