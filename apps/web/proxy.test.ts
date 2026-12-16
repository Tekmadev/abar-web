/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeSession } from '@/test/auth-fixture';

import { TEAM_RETURN_COOKIE } from './lib/access/return-to';
import { newTeamAccess, TEAM_ACCESS_COOKIE } from './lib/access/token';
import type { AuthResult } from './lib/auth/gotrue';
import { encodeSession, type Session, SESSION_COOKIE } from './lib/auth/session';
import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS } from './lib/orders-screen/device-session';
import { config, proxy } from './proxy';

const refreshSession = vi.hoisted(() => vi.fn<(token: string) => Promise<AuthResult<Session>>>());
vi.mock('@/lib/auth/gotrue', () => ({ refreshSession }));

function request(
  url: string,
  cookie?: string,
  init: { method?: string; headers?: Record<string, string> } = {},
): NextRequest {
  const parsed = new URL(url);
  return new NextRequest(url, {
    method: init.method ?? 'GET',
    headers: { host: parsed.host, ...(cookie === undefined ? {} : { cookie }), ...init.headers },
  });
}

// Fictional values: never a real code or secret in this public repo.
const team = { code: 'example-team-code', secret: 'x'.repeat(32) };

describe('proxy', () => {
  it('passes local requests through', async () => {
    const response = await proxy(request('http://localhost:3000/dashboard'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('rewrites dashboard host requests into the dashboard route group', async () => {
    const response = await proxy(request('https://dashboard.abar.food/menu?tab=items'));
    const rewrite = new URL(response.headers.get('x-middleware-rewrite') ?? '');
    expect(rewrite.pathname).toBe('/dashboard/menu');
    expect(rewrite.searchParams.get('tab')).toBe('items');
  });

  it('redirects with 308 and keeps the query string', async () => {
    const response = await proxy(request('https://abar.food/orders/redeem?code=ABC'));
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://orders.abar.food/redeem?code=ABC');
  });
});

describe('proxy before launch', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the opening-soon page on the production site', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = await proxy(request('https://abar.food/'));
    const rewrite = new URL(response.headers.get('x-middleware-rewrite') ?? '');
    expect(rewrite.pathname).toBe('/opening-soon');
  });

  it('sends other addresses to the home page with a temporary redirect', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = await proxy(request('https://abar.food/r/bella-casa'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://abar.food/');
  });

  it('keeps the host and port when redirecting on a local or preview host', async () => {
    vi.stubEnv('ABAR_PRELAUNCH', '1');
    const response = await proxy(request('http://localhost:3000/dashboard'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/');
  });

  it('turns off with ABAR_PRELAUNCH=0', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_PRELAUNCH', '0');
    const response = await proxy(request('https://abar.food/r/bella-casa'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('lets the keep-alive cron job through on the production site', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    for (const url of [
      'https://abar.food/api/cron/keep-alive',
      'https://abar-web.vercel.app/api/cron/keep-alive',
    ]) {
      const response = await proxy(request(url));
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(response.headers.has('location')).toBe(false);
    }
  });

  it('shows the whole site to a browser with team access', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', team.code);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', team.secret);
    const cookie = `${TEAM_ACCESS_COOKIE}=${newTeamAccess(team, Date.now())}`;

    const restaurant = await proxy(request('https://abar.food/r/bella-casa', cookie));
    expect(restaurant.headers.get('x-middleware-next')).toBe('1');
    // The home page itself, not the opening-soon page.
    const home = await proxy(request('https://abar.food/', cookie));
    expect(home.headers.get('x-middleware-next')).toBe('1');
    // The Orders screen and the dashboard by path on abar.food, before their own hosts exist.
    for (const url of ['https://abar.food/orders', 'https://abar.food/dashboard']) {
      const area = await proxy(request(url, cookie));
      expect(area.headers.get('x-middleware-next')).toBe('1');
      expect(area.headers.has('location')).toBe(false);
    }
    // The other hosts route as they will after launch.
    const dashboard = await proxy(request('https://dashboard.abar.food/menu', cookie));
    expect(new URL(dashboard.headers.get('x-middleware-rewrite') ?? '').pathname).toBe(
      '/dashboard/menu',
    );
  });

  it('keeps the opening-soon page for a missing, expired or forged team cookie', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', team.code);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', team.secret);
    const expired = newTeamAccess(team, Date.now() - 31 * 24 * 60 * 60 * 1000);
    const forged = newTeamAccess({ ...team, secret: 'y'.repeat(32) }, Date.now());
    for (const cookie of [
      undefined,
      `${TEAM_ACCESS_COOKIE}=${expired}`,
      `${TEAM_ACCESS_COOKIE}=${forged}`,
      `${TEAM_ACCESS_COOKIE}=yes`,
      `other_cookie=${newTeamAccess(team, Date.now())}`,
    ]) {
      const response = await proxy(request('https://abar.food/r/bella-casa', cookie));
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('https://abar.food/');
    }
  });

  it('ignores a team cookie while team access is off', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const cookie = `${TEAM_ACCESS_COOKIE}=${newTeamAccess(team, Date.now())}`;
    const response = await proxy(request('https://abar.food/r/bella-casa', cookie));
    expect(response.status).toBe(307);
  });

  it('serves team access to everyone, so the team can enter its code', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = await proxy(request('https://abar.food/access'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('stays off on previews', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const response = await proxy(request('https://abar-web-git-x.vercel.app/r/bella-casa'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it("keeps where a browser without team access was going, for the team's code", async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', team.code);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', team.secret);
    for (const path of ['/q/7KQ2MXPA', '/r/bella-casa?t=12', '/orders']) {
      const response = await proxy(request(`https://abar.food${path}`));
      // The public page is the same as before: a redirect to the home page.
      expect(response.status).toBe(307);
      expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/');
      expect(response.cookies.get(TEAM_RETURN_COOKIE)).toMatchObject({
        name: TEAM_RETURN_COOKIE,
        value: path,
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60,
        domain: 'abar.food',
      });
    }
  });

  it('keeps nothing for sign-in addresses, prefetches, form posts, or with team access off', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', team.code);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', team.secret);
    const kept = (response: Response) => response.headers.get('set-cookie') ?? '';
    const signIn = await proxy(request('https://abar.food/auth/callback?code=one-time'));
    expect(signIn.status).toBe(307);
    expect(kept(signIn)).not.toContain(TEAM_RETURN_COOKIE);
    const prefetch = await proxy(
      request('https://abar.food/r/bella-casa', undefined, {
        headers: { 'next-router-prefetch': '1' },
      }),
    );
    expect(kept(prefetch)).not.toContain(TEAM_RETURN_COOKIE);
    const post = await proxy(
      request('https://abar.food/r/bella-casa', undefined, { method: 'POST' }),
    );
    expect(kept(post)).not.toContain(TEAM_RETURN_COOKIE);

    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', '');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', '');
    const off = await proxy(request('https://abar.food/q/7KQ2MXPA'));
    expect(off.status).toBe(307);
    expect(kept(off)).not.toContain(TEAM_RETURN_COOKIE);
  });
});

describe("proxy and the diner's session", () => {
  const stale = fakeSession({}, Math.floor(Date.now() / 1000) + 10);

  afterEach(() => {
    refreshSession.mockReset();
  });

  it('leaves a fresh session alone', async () => {
    const cookie = `${SESSION_COOKIE}=${encodeSession(fakeSession())}`;
    const response = await proxy(request('http://localhost:3000/r/bella-casa', cookie));
    expect(refreshSession).not.toHaveBeenCalled();
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it('refreshes one about to expire, for the page and the browser', async () => {
    const next = fakeSession();
    refreshSession.mockResolvedValue({ ok: true, value: next });
    const cookie = `${SESSION_COOKIE}=${encodeSession(stale)}`;
    const response = await proxy(request('https://abar.food/r/bella-casa/welcome', cookie));
    expect(refreshSession).toHaveBeenCalledWith(stale.refreshToken);
    const saved = response.cookies.get(SESSION_COOKIE);
    expect(saved?.value).toBe(encodeSession(next));
    expect(saved).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    // The page reads the request's cookies: it gets the new session too.
    expect(response.headers.get('x-middleware-request-cookie')).toContain(encodeSession(next));
  });

  it('removes a session Supabase has ended', async () => {
    refreshSession.mockResolvedValue({ ok: false, error: 'session_expired' });
    const cookie = `${SESSION_COOKIE}=${encodeSession(stale)}`;
    const response = await proxy(request('https://abar.food/rewards/x', cookie));
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });
});

describe("proxy and an Orders screen's session", () => {
  const stale = fakeSession({}, Math.floor(Date.now() / 1000) + 10);

  afterEach(() => {
    refreshSession.mockReset();
  });

  it("refreshes it apart from a person's session, and keeps it for months", async () => {
    const person = fakeSession();
    const next = fakeSession();
    refreshSession.mockResolvedValue({ ok: true, value: next });
    const cookie = `${SESSION_COOKIE}=${encodeSession(person)}; ${DEVICE_COOKIE}=${encodeSession(stale)}`;
    const response = await proxy(request('https://orders.abar.food/', cookie));
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledWith(stale.refreshToken);
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect(response.cookies.get(DEVICE_COOKIE)).toMatchObject({
      value: encodeSession(next),
      httpOnly: true,
      secure: true,
      maxAge: DEVICE_COOKIE_DAYS * 86_400,
    });
    expect(response.headers.get('x-middleware-request-cookie')).toContain(encodeSession(next));
  });

  it('removes a screen session Supabase has ended', async () => {
    refreshSession.mockResolvedValue({ ok: false, error: 'session_expired' });
    const cookie = `${DEVICE_COOKIE}=${encodeSession(stale)}`;
    const response = await proxy(request('https://orders.abar.food/', cookie));
    expect(response.cookies.get(DEVICE_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });
});

describe('proxy matcher', () => {
  const [pattern] = config.matcher;
  const matches = (pathname: string) => new RegExp(`^${pattern}$`).test(pathname);

  it('never sees the logo, icons, manifest or social image, so they load before launch too', async () => {
    for (const path of [
      '/favicon.ico',
      '/icon.svg',
      '/apple-icon.png',
      '/manifest.webmanifest',
      '/brand/abar-logo-horizontal-color.svg',
      '/brand/abar-loader-on-cream.svg',
      '/brand/og-image.png',
    ]) {
      expect(matches(path)).toBe(false);
    }
  });

  it('never sees API routes, so the keep-alive cron job and the health check are not redirected', async () => {
    for (const path of ['/api/cron/keep-alive', '/api/health']) {
      expect(matches(path)).toBe(false);
    }
  });

  it('sees pages', async () => {
    for (const path of ['/', '/opening-soon', '/access', '/r/bella-casa', '/dashboard']) {
      expect(matches(path)).toBe(true);
    }
  });
});
