/** @vitest-environment node */
import { DELETE_ACCOUNT_PATH, ROBOT_CHECK_PATH } from '@tekmadev/abar-shared/constants';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type RouteDecision } from './areas';
import {
  ACCESS_PATH,
  isPrelaunch,
  KEEP_ALIVE_PATH,
  OPENING_SOON_PATH,
  PRIVACY_PATH,
  REMINDERS_PATH,
  resolvePrelaunchRoute,
  resolveTeamAccessRoute,
  TERMS_PATH,
} from './prelaunch';

const root = 'abar.food';
const route = (host: string, pathname: string): RouteDecision =>
  resolvePrelaunchRoute({ host, pathname, rootDomain: root });

describe('isPrelaunch', () => {
  it('is on in Vercel production and off everywhere else by default', () => {
    expect(isPrelaunch({ vercelEnv: 'production', flag: undefined })).toBe(true);
    expect(isPrelaunch({ vercelEnv: 'preview', flag: undefined })).toBe(false);
    expect(isPrelaunch({ vercelEnv: 'development', flag: undefined })).toBe(false);
    expect(isPrelaunch({ vercelEnv: undefined, flag: undefined })).toBe(false);
  });

  it('follows the flag when it is set', () => {
    expect(isPrelaunch({ vercelEnv: 'production', flag: false })).toBe(false);
    expect(isPrelaunch({ vercelEnv: undefined, flag: true })).toBe(true);
    expect(isPrelaunch({ vercelEnv: 'preview', flag: true })).toBe(true);
  });
});

describe('resolvePrelaunchRoute', () => {
  it('shows the opening-soon page at the root of the site', () => {
    expect(route('abar.food', '/')).toEqual({ kind: 'rewrite', pathname: OPENING_SOON_PATH });
    expect(route('abar-web.vercel.app', '/')).toEqual({
      kind: 'rewrite',
      pathname: OPENING_SOON_PATH,
    });
  });

  it('serves the page itself, the privacy notice, the terms and error reporting as they are', () => {
    expect([PRIVACY_PATH, TERMS_PATH]).toEqual(['/privacy', '/terms']);
    for (const path of [OPENING_SOON_PATH, PRIVACY_PATH, TERMS_PATH, '/sentry-tunnel']) {
      expect(route('abar.food', path)).toEqual({ kind: 'next' });
      expect(route('abar-web.vercel.app', path)).toEqual({ kind: 'next' });
    }
  });

  it("serves the app's check against robots, which the team's phones open before launch", () => {
    expect(route('abar.food', ROBOT_CHECK_PATH)).toEqual({ kind: 'next' });
  });

  it('serves team access, where the team enters its code, on every host', () => {
    expect(ACCESS_PATH).toBe('/access');
    for (const host of [
      'abar.food',
      'www.abar.food',
      'dashboard.abar.food',
      'abar-web.vercel.app',
    ]) {
      expect(route(host, ACCESS_PATH)).toEqual({ kind: 'next' });
    }
    for (const path of ['/accessories', '/access-old']) {
      expect(route('abar.food', path)).toEqual({
        kind: 'redirect',
        pathname: '/',
        temporary: true,
      });
    }
  });

  it('lets the daily cron jobs through, which never follow a redirect', () => {
    expect(KEEP_ALIVE_PATH).toBe('/api/cron/keep-alive');
    expect(REMINDERS_PATH).toBe('/api/cron/reminders');
    for (const host of ['abar.food', 'abar-web.vercel.app']) {
      expect(route(host, KEEP_ALIVE_PATH)).toEqual({ kind: 'next' });
      expect(route(host, REMINDERS_PATH)).toEqual({ kind: 'next' });
    }
    expect(route('abar.food', '/api/cron/other')).toEqual({
      kind: 'redirect',
      pathname: '/',
      temporary: true,
    });
  });

  it('sends every other address on the site to the root, temporarily', () => {
    // Open from launch on: it texts codes (docs/RUNBOOK.md, "Deleting an account").
    expect(route('abar.food', DELETE_ACCOUNT_PATH)).toEqual({
      kind: 'redirect',
      pathname: '/',
      temporary: true,
    });
    expect(route('abar.food', '/r/bella-casa')).toEqual({
      kind: 'redirect',
      pathname: '/',
      temporary: true,
    });
    expect(route('abar.food', '/dashboard')).toEqual({
      kind: 'redirect',
      pathname: '/',
      temporary: true,
    });
    expect(route('abar.food', '/iconic')).toEqual({
      kind: 'redirect',
      pathname: '/',
      temporary: true,
    });
    // Only the privacy notice and the terms themselves are open, not every address that
    // starts like them.
    for (const path of ['/privacy-old', '/terms-of-sale', '/termsx']) {
      expect(route('abar.food', path)).toEqual({
        kind: 'redirect',
        pathname: '/',
        temporary: true,
      });
    }
  });

  it('sends production subdomains to the apex', () => {
    for (const host of ['www.abar.food', 'dashboard.abar.food', 'ORDERS.abar.food:443']) {
      expect(route(host, '/')).toEqual({
        kind: 'redirect',
        host: root,
        pathname: '/',
        temporary: true,
      });
    }
  });

  it('never redirects twice and never redirects permanently', () => {
    const segment = fc.stringMatching(/^[a-z0-9-]{1,12}$/);
    const pathArb = fc.array(segment, { maxLength: 4 }).map((parts) => `/${parts.join('/')}`);
    const hostArb = fc.constantFrom(
      'abar.food',
      'www.abar.food',
      'dashboard.abar.food',
      'orders.abar.food',
      'abar-web.vercel.app',
    );
    fc.assert(
      fc.property(hostArb, pathArb, (host, pathname) => {
        const first = route(host, pathname);
        if (first.kind === 'redirect') {
          expect(first.temporary).toBe(true);
          expect(route(first.host ?? host, first.pathname).kind).not.toBe('redirect');
        }
      }),
    );
  });
});

describe('resolveTeamAccessRoute', () => {
  const teamRoute = (host: string, pathname: string): RouteDecision =>
    resolveTeamAccessRoute({ host, pathname, rootDomain: root });

  it('opens every area by path on the root domain, as on previews', () => {
    for (const pathname of [
      '/',
      '/orders',
      '/orders/setup',
      '/dashboard',
      '/r/bella-casa',
      '/access',
    ]) {
      expect(teamRoute('abar.food', pathname)).toEqual({ kind: 'next' });
    }
    expect(teamRoute('Abar.Food:443', '/orders')).toEqual({ kind: 'next' });
  });

  it('routes the other hosts as they will after launch', () => {
    expect(teamRoute('orders.abar.food', '/')).toEqual({ kind: 'rewrite', pathname: '/orders' });
    expect(teamRoute('dashboard.abar.food', '/menu')).toEqual({
      kind: 'rewrite',
      pathname: '/dashboard/menu',
    });
    expect(teamRoute('www.abar.food', '/orders')).toMatchObject({ kind: 'redirect' });
  });

  it('leaves local and preview hosts to route by path', () => {
    expect(teamRoute('localhost:3101', '/orders')).toEqual({ kind: 'next' });
    expect(teamRoute('abar-web-git-x.vercel.app', '/dashboard')).toEqual({ kind: 'next' });
  });
});
