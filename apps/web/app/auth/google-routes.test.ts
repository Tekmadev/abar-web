/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { decodeGoogleFlow, encodeGoogleFlow, GOOGLE_FLOW_COOKIE } from '@/lib/auth/google';
import { decodeSession, SESSION_COOKIE } from '@/lib/auth/session';
import { fakeSession } from '@/test/auth-fixture';

import { GET as callback } from './callback/route';
import { GET as start } from './google/route';

vi.mock('next/server', async (original) => ({
  ...(await original<object>()),
  connection: () => Promise.resolve(),
}));
const authEnv = vi.hoisted(() => ({ ABAR_GOOGLE_SIGN_IN: true }));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => authEnv }));
const gotrue = vi.hoisted(() => ({
  googleAuthorizeUrl: vi.fn(
    (redirectTo: string, challenge: string) =>
      `https://example.supabase.co/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&code_challenge=${challenge}`,
  ),
  exchangeAuthCode: vi.fn(),
}));
vi.mock('@/lib/auth/gotrue', () => gotrue);
const reportServerError = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const claimPage = '/r/bella-casa/order/3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f/claim';
const flow = { verifier: 'v'.repeat(43), next: claimPage };

function request(path: string, cookie?: string) {
  return new NextRequest(`https://abar.food${path}`, {
    headers: cookie === undefined ? {} : { cookie },
  });
}

beforeEach(() => {
  authEnv.ABAR_GOOGLE_SIGN_IN = true;
  vi.clearAllMocks();
});

describe('/auth/google', () => {
  it('is not found while Google sign-in is off', async () => {
    authEnv.ABAR_GOOGLE_SIGN_IN = false;
    expect((await start(request(`/auth/google?next=${claimPage}`))).status).toBe(404);
  });

  it('returns only to a claim page', async () => {
    expect((await start(request('/auth/google?next=https://evil.example'))).status).toBe(400);
  });

  it('goes to Google with a challenge, keeping the verifier in a short cookie', async () => {
    const response = await start(request(`/auth/google?next=${encodeURIComponent(claimPage)}`));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toMatch(/^https:\/\/example\.supabase\.co\//);
    expect(gotrue.googleAuthorizeUrl).toHaveBeenCalledWith(
      'https://abar.food/auth/callback',
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    );
    const cookie = response.cookies.get(GOOGLE_FLOW_COOKIE);
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, maxAge: 600 });
    expect(decodeGoogleFlow(cookie?.value)?.next).toBe(claimPage);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('says Google failed when Supabase is not set up', async () => {
    gotrue.googleAuthorizeUrl.mockReturnValueOnce(null as unknown as string);
    const response = await start(request(`/auth/google?next=${claimPage}`));
    expect(response.headers.get('location')).toBe(`https://abar.food${claimPage}?google=failed`);
  });
});

describe('/auth/callback', () => {
  const flowCookie = `${GOOGLE_FLOW_COOKIE}=${encodeGoogleFlow(flow)}`;

  it('is not found while Google sign-in is off', async () => {
    authEnv.ABAR_GOOGLE_SIGN_IN = false;
    expect((await callback(request('/auth/callback?code=c', flowCookie))).status).toBe(404);
  });

  it('saves the session and returns to the claim page', async () => {
    const session = fakeSession({ phone: '', email: 'sam@example.com' });
    gotrue.exchangeAuthCode.mockResolvedValue({ ok: true, value: session });
    const response = await callback(request('/auth/callback?code=c', flowCookie));
    expect(gotrue.exchangeAuthCode).toHaveBeenCalledWith('c', flow.verifier);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`https://abar.food${claimPage}`);
    expect(decodeSession(response.cookies.get(SESSION_COOKIE)?.value ?? '')).toEqual(session);
    expect(response.cookies.get(GOOGLE_FLOW_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });

  it('says Google failed, and reports it when Supabase could not be reached', async () => {
    gotrue.exchangeAuthCode.mockResolvedValue({ ok: false, error: 'unavailable' });
    const response = await callback(request('/auth/callback?code=c', flowCookie));
    expect(response.headers.get('location')).toBe(`https://abar.food${claimPage}?google=failed`);
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect(reportServerError).toHaveBeenCalled();
  });

  it('opens the claim page again when the diner turned Google down', async () => {
    const response = await callback(request('/auth/callback?error=access_denied', flowCookie));
    expect(response.headers.get('location')).toBe(`https://abar.food${claimPage}`);
    expect(gotrue.exchangeAuthCode).not.toHaveBeenCalled();
  });

  it('goes home without its cookie', async () => {
    const response = await callback(request('/auth/callback?code=c'));
    expect(response.headers.get('location')).toBe('https://abar.food/');
    expect(gotrue.exchangeAuthCode).not.toHaveBeenCalled();
  });
});
