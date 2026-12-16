/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TEAM_ACCESS_FIELD, TEAM_ACCESS_IDLE } from './state';
import { TEAM_ACCESS_COOKIE, verifyTeamAccess } from './token';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));

let requestHeaders = new Headers();
const cookieSet = vi.fn();
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () => Promise.resolve({ set: cookieSet }),
}));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect to ${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

const reportServerError = vi.fn<(error: unknown, area: string) => Promise<void>>(() =>
  Promise.resolve(),
);
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { enterTeamAccessAction, signOutTeamAccessAction } = await import('./action');

const code = 'example-team-code';
const secret = 'x'.repeat(32);

function form(value: string): FormData {
  const data = new FormData();
  data.set(TEAM_ACCESS_FIELD, value);
  return data;
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
  throw new Error('No redirect');
}

beforeEach(() => {
  requestHeaders = new Headers({ host: 'abar.food', 'x-real-ip': '203.0.113.7' });
  vi.stubEnv('ABAR_TEAM_ACCESS_CODE', code);
  vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', secret);
  vi.stubEnv('VERCEL', '1');
});

afterEach(() => {
  vi.unstubAllEnvs();
  scheduled.length = 0;
});

describe('enterTeamAccessAction', () => {
  it('sets a cookie for the whole production site and goes to the home page', async () => {
    expect(await redirectOf(enterTeamAccessAction(TEAM_ACCESS_IDLE, form(code)))).toBe('/access');
    expect(cookieSet).toHaveBeenCalledOnce();
    const [name, value, options] = cookieSet.mock.calls[0] as [string, string, object];
    expect(name).toBe(TEAM_ACCESS_COOKIE);
    expect(verifyTeamAccess(value, { code, secret }, Date.now())).toBeDefined();
    expect(options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
      domain: 'abar.food',
    });
  });

  it('answers with the form state and sets nothing for a wrong code', async () => {
    expect(await enterTeamAccessAction(TEAM_ACCESS_IDLE, form('not-the-code'))).toEqual({
      status: 'wrong',
    });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('is off without the settings', async () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', '');
    expect(await enterTeamAccessAction(TEAM_ACCESS_IDLE, form(code))).toEqual({ status: 'off' });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('limits tries per address, trusting x-real-ip only on Vercel', async () => {
    requestHeaders.set('x-real-ip', '192.0.2.50');
    for (let i = 0; i < 5; i += 1) {
      expect(await enterTeamAccessAction(TEAM_ACCESS_IDLE, form('guess'))).toEqual({
        status: 'wrong',
      });
    }
    expect(await enterTeamAccessAction(TEAM_ACCESS_IDLE, form(code))).toEqual({
      status: 'rate_limited',
    });
    // Off Vercel the header is not trusted, so this address is unknown and not yet limited.
    vi.stubEnv('VERCEL', '');
    expect(await redirectOf(enterTeamAccessAction(TEAM_ACCESS_IDLE, form(code)))).toBe('/access');
  });

  it('reports a failure without throwing, and without what was typed', async () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'too short');
    expect(await enterTeamAccessAction(TEAM_ACCESS_IDLE, form(code))).toEqual({
      status: 'error',
    });
    expect(scheduled).toHaveLength(1);
    await scheduled[0]?.();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'team-access');
    expect(String(reportServerError.mock.calls[0]?.[0])).not.toContain(code);
  });
});

describe('signOutTeamAccessAction', () => {
  it('removes the cookie from the whole production site and shows /access again', async () => {
    requestHeaders = new Headers({ host: 'dashboard.abar.food' });
    expect(await redirectOf(signOutTeamAccessAction())).toBe('/access');
    expect(cookieSet).toHaveBeenCalledWith(TEAM_ACCESS_COOKIE, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      domain: 'abar.food',
    });
  });

  it('removes a cookie on a local host as it was set', async () => {
    requestHeaders = new Headers({ host: 'localhost:3101' });
    expect(await redirectOf(signOutTeamAccessAction())).toBe('/access');
    expect(cookieSet).toHaveBeenCalledWith(TEAM_ACCESS_COOKIE, '', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  });
});
