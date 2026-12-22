/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DINER_PHONE, fakeJwt } from '@/test/auth-fixture';

import {
  authErrorFor,
  endSession,
  exchangeAuthCode,
  googleAuthorizeUrl,
  refreshSession,
  requestPhoneChange,
  sendPhoneCode,
  sessionFromAnswer,
  signInAnonymously,
  verifyPhoneCode,
} from './gotrue';

const env = vi.hoisted(
  (): Record<
    'NEXT_PUBLIC_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    string | undefined
  > => ({
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199/',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }),
);
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const fetchMock = vi.fn<typeof fetch>();

/** The address of a fetch call, whichever form it was given in. */
function urlOf(input: Parameters<typeof fetch>[0] | undefined): string {
  if (input === undefined) return '';
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const tokens = {
  access_token: fakeJwt({ sub: 'user' }),
  refresh_token: 'next-refresh',
  expires_at: 1_800_000_000,
  expires_in: 3600,
};

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  return {
    url: urlOf(url),
    init: init ?? {},
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:3199/';
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('texting a code', () => {
  it('asks Supabase Auth with the publishable key, creating the account if needed', async () => {
    fetchMock.mockResolvedValue(answer({}));
    await expect(sendPhoneCode(DINER_PHONE)).resolves.toEqual({ ok: true, value: null });
    const call = lastCall();
    expect(call.url).toBe('http://127.0.0.1:3199/auth/v1/otp');
    expect(call.init.method).toBe('POST');
    expect(call.headers.get('apikey')).toBe('sb_publishable_test');
    expect(call.headers.get('sb-forwarded-for')).toBeNull();
    expect(call.body).toEqual({ phone: DINER_PHONE, create_user: true, channel: 'sms' });
  });

  it("passes the diner's address with the key it is given", async () => {
    fetchMock.mockResolvedValue(answer({}));
    await sendPhoneCode(DINER_PHONE, { apiKey: 'sb_secret_test', forwardedFor: '203.0.113.7' });
    const call = lastCall();
    expect(call.headers.get('apikey')).toBe('sb_secret_test');
    expect(call.headers.get('sb-forwarded-for')).toBe('203.0.113.7');
  });

  it.each([
    [{ error_code: 'over_sms_send_rate_limit' }, 429, 'too_many_attempts'],
    [{ error_code: 'sms_send_failed' }, 500, 'sms_failed'],
    [{ error_code: 'captcha_failed' }, 400, 'robot_check'],
    [{ error_code: 'validation_failed' }, 400, 'invalid_phone'],
    [{ error_code: 'phone_provider_disabled' }, 400, 'unavailable'],
    [{}, 503, 'unavailable'],
  ])('reads %j (%i) as %s', async (body, status, error) => {
    fetchMock.mockResolvedValue(answer(body, status));
    await expect(sendPhoneCode(DINER_PHONE)).resolves.toEqual({ ok: false, error });
  });

  it('reads a network failure or a missing setup as unavailable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(sendPhoneCode(DINER_PHONE)).resolves.toEqual({ ok: false, error: 'unavailable' });
    env.NEXT_PUBLIC_SUPABASE_URL = undefined;
    await expect(sendPhoneCode(DINER_PHONE)).resolves.toEqual({ ok: false, error: 'unavailable' });
  });

  it('adds a number to a signed-in account with its token', async () => {
    fetchMock.mockResolvedValue(answer({ id: 'user' }));
    await expect(requestPhoneChange('access', DINER_PHONE)).resolves.toEqual({
      ok: true,
      value: null,
    });
    const call = lastCall();
    expect(call.url).toBe('http://127.0.0.1:3199/auth/v1/user');
    expect(call.init.method).toBe('PUT');
    expect(call.headers.get('authorization')).toBe('Bearer access');
    expect(call.body).toEqual({ phone: DINER_PHONE });
    fetchMock.mockResolvedValue(answer({ error_code: 'phone_exists' }, 422));
    await expect(requestPhoneChange('access', DINER_PHONE)).resolves.toEqual({
      ok: false,
      error: 'phone_exists',
    });
  });
});

describe('checking a code', () => {
  it('answers with the new session', async () => {
    fetchMock.mockResolvedValue(answer(tokens));
    await expect(verifyPhoneCode(DINER_PHONE, '123456', 'sms')).resolves.toEqual({
      ok: true,
      value: {
        accessToken: tokens.access_token,
        refreshToken: 'next-refresh',
        expiresAt: 1_800_000_000,
      },
    });
    expect(lastCall().body).toEqual({ type: 'sms', phone: DINER_PHONE, token: '123456' });
  });

  it.each([
    [{ error_code: 'otp_expired' }, 403, 'invalid_code'],
    [{ error_code: 'validation_failed' }, 400, 'invalid_code'],
    [{ msg: 'Token has expired or is invalid' }, 403, 'invalid_code'],
    [{ error_code: 'over_request_rate_limit' }, 429, 'too_many_attempts'],
  ])('reads %j (%i) as %s', async (body, status, error) => {
    fetchMock.mockResolvedValue(answer(body, status));
    await expect(verifyPhoneCode(DINER_PHONE, '123456', 'phone_change')).resolves.toEqual({
      ok: false,
      error,
    });
  });

  it('refuses an answer without tokens', async () => {
    fetchMock.mockResolvedValue(answer({ user: {} }));
    await expect(verifyPhoneCode(DINER_PHONE, '123456', 'sms')).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});

describe('sessions', () => {
  it('refreshes with the refresh token', async () => {
    fetchMock.mockResolvedValue(answer(tokens));
    const result = await refreshSession('old-refresh');
    expect(result.ok).toBe(true);
    expect(lastCall().url).toBe('http://127.0.0.1:3199/auth/v1/token?grant_type=refresh_token');
    expect(lastCall().body).toEqual({ refresh_token: 'old-refresh' });
  });

  it('reads a used or unknown refresh token as signed out', async () => {
    fetchMock.mockResolvedValue(answer({ error_code: 'refresh_token_already_used' }, 400));
    await expect(refreshSession('old')).resolves.toEqual({ ok: false, error: 'session_expired' });
    fetchMock.mockResolvedValue(answer({ error: 'invalid_grant' }, 400));
    await expect(refreshSession('old')).resolves.toEqual({ ok: false, error: 'session_expired' });
  });

  it("keeps a session when Supabase can't be reached", async () => {
    fetchMock.mockResolvedValue(answer({}, 502));
    await expect(refreshSession('old')).resolves.toEqual({ ok: false, error: 'unavailable' });
  });

  it('swaps Google’s code and the verifier for a session', async () => {
    fetchMock.mockResolvedValue(answer(tokens));
    await expect(exchangeAuthCode('code', 'verifier')).resolves.toMatchObject({ ok: true });
    expect(lastCall().url).toBe('http://127.0.0.1:3199/auth/v1/token?grant_type=pkce');
    expect(lastCall().body).toEqual({ auth_code: 'code', code_verifier: 'verifier' });
  });

  it('ends only this session', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await endSession('access');
    expect(lastCall().url).toBe('http://127.0.0.1:3199/auth/v1/logout?scope=local');
    expect(lastCall().headers.get('authorization')).toBe('Bearer access');
  });

  it('works out the expiry when only its length is given', () => {
    const now = Date.UTC(2026, 11, 15);
    expect(
      sessionFromAnswer({ access_token: 'a.b.c', refresh_token: 'r', expires_in: 3600 }, now),
    ).toEqual({ accessToken: 'a.b.c', refreshToken: 'r', expiresAt: now / 1000 + 3600 });
  });

  it('reads an unknown error as unavailable', () => {
    expect(authErrorFor({ status: 418, body: {} }, 'session')).toBe('unavailable');
    expect(authErrorFor(null, 'verify')).toBe('unavailable');
  });
});

describe('anonymous sessions', () => {
  it('signs up with no details and answers with the session', async () => {
    fetchMock.mockResolvedValueOnce(answer(tokens));
    await expect(signInAnonymously()).resolves.toEqual({
      ok: true,
      value: {
        accessToken: tokens.access_token,
        refreshToken: 'next-refresh',
        expiresAt: 1_800_000_000,
      },
    });
    const call = lastCall();
    expect(call.url).toBe('http://127.0.0.1:3199/auth/v1/signup');
    expect(call.init.method).toBe('POST');
    expect(call.body).toEqual({ data: {} });
    expect(call.headers.get('apikey')).toBe('sb_publishable_test');
    expect(call.headers.get('authorization')).toBeNull();
  });

  it("passes the diner's address with the key it is given", async () => {
    fetchMock.mockResolvedValueOnce(answer(tokens));
    await signInAnonymously({ apiKey: 'sb_secret_test', forwardedFor: '203.0.113.7' });
    const call = lastCall();
    expect(call.headers.get('apikey')).toBe('sb_secret_test');
    expect(call.headers.get('sb-forwarded-for')).toBe('203.0.113.7');
  });

  it('reads a limit as too many attempts, and anonymous sign-ins turned off as unavailable', async () => {
    fetchMock.mockResolvedValueOnce(answer({ error_code: 'over_request_rate_limit' }, 429));
    await expect(signInAnonymously()).resolves.toEqual({ ok: false, error: 'too_many_attempts' });
    fetchMock.mockResolvedValueOnce(answer({ error_code: 'anonymous_provider_disabled' }, 422));
    await expect(signInAnonymously()).resolves.toEqual({ ok: false, error: 'unavailable' });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(signInAnonymously()).resolves.toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('Google', () => {
  it('goes to Supabase’s authorize page with the PKCE challenge', () => {
    const url = new URL(googleAuthorizeUrl('https://abar.food/auth/callback', 'challenge') ?? '');
    expect(url.origin + url.pathname).toBe('http://127.0.0.1:3199/auth/v1/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      provider: 'google',
      redirect_to: 'https://abar.food/auth/callback',
      code_challenge: 'challenge',
      code_challenge_method: 's256',
    });
  });

  it('has nowhere to go without Supabase', () => {
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = undefined;
    expect(googleAuthorizeUrl('https://abar.food/auth/callback', 'challenge')).toBeNull();
  });
});
