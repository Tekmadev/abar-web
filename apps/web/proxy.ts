import { type NextRequest, NextResponse } from 'next/server';

import { teamAccessConfig } from '@/lib/access/config';
import { TEAM_RETURN_COOKIE, TEAM_RETURN_SECONDS, teamReturnPath } from '@/lib/access/return-to';
import { TEAM_ACCESS_COOKIE, teamAccessCookieOptions, verifyTeamAccess } from '@/lib/access/token';
import {
  SESSION_COOKIE,
  type SessionCookieChange,
  sessionCookieChange,
} from '@/lib/auth/proxy-refresh';
import { SESSION_COOKIE_DAYS, sessionCookieOptions } from '@/lib/auth/session';
import { readProxyEnv } from '@/lib/env/proxy';
import { publicEnv } from '@/lib/env/public';
import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS } from '@/lib/orders-screen/device-session';
import { resolveRoute } from '@/lib/routing/areas';
import {
  isPrelaunch,
  resolvePrelaunchRoute,
  resolveTeamAccessRoute,
} from '@/lib/routing/prelaunch';

/**
 * Host-based routing (build plan section 5). Auth guards join this in W2;
 * they stay optimistic here and are always re-checked on the server.
 * Before launch, the public site shows only the opening-soon page (see lib/routing/prelaunch.ts),
 * except to a browser with a valid team access cookie (lib/access), which gets the whole site,
 * every area also by path on abar.food itself (`resolveTeamAccessRoute`). Where a browser without
 * it was going (a table's QR code, say) is kept for an hour (lib/access/return-to.ts), so that
 * entering the code at /access goes back there.
 * A session about to expire is refreshed here, before the page reads it: a person's (lib/auth)
 * and an Orders screen's (lib/orders-screen).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const env = readProxyEnv();
  const input = {
    host: request.headers.get('host') ?? request.nextUrl.host,
    pathname: request.nextUrl.pathname,
    rootDomain: publicEnv.NEXT_PUBLIC_ROOT_DOMAIN,
  };
  const prelaunch = isPrelaunch({ vercelEnv: env.VERCEL_ENV, flag: env.ABAR_PRELAUNCH });
  const stopped = prelaunch && !hasTeamAccess(request, env);
  const decision = !prelaunch
    ? resolveRoute(input)
    : stopped
      ? resolvePrelaunchRoute(input)
      : resolveTeamAccessRoute(input);

  switch (decision.kind) {
    case 'next':
    case 'rewrite': {
      const now = Date.now();
      // A person's session, and an Orders screen's own (lib/orders-screen), are refreshed alike.
      const changes = await Promise.all(
        REFRESHED_COOKIES.map(async ({ name, maxAgeDays }) => ({
          name,
          maxAgeDays,
          change: await sessionCookieChange(request.cookies.get(name)?.value, now),
        })),
      );
      // The page reads the request's cookies: give it the refreshed session, or none.
      for (const { name, change } of changes) {
        if (change.kind === 'set') request.cookies.set(name, change.value);
        if (change.kind === 'clear') request.cookies.delete(name);
      }
      const forward = { request: { headers: request.headers } };
      let response: NextResponse;
      if (decision.kind === 'next') {
        response = NextResponse.next(forward);
      } else {
        const url = request.nextUrl.clone();
        url.pathname = decision.pathname;
        response = NextResponse.rewrite(url, forward);
      }
      for (const { name, maxAgeDays, change } of changes) {
        saveSessionCookie(response, name, change, input.host, maxAgeDays);
      }
      return response;
    }
    case 'redirect': {
      const url = request.nextUrl.clone();
      if (decision.host !== undefined) {
        url.protocol = 'https:';
        url.host = decision.host;
        url.port = '';
      }
      url.pathname = decision.pathname;
      const response = NextResponse.redirect(url, decision.temporary ? 307 : 308);
      if (stopped && teamAccessConfig(env) !== undefined) rememberReturn(request, response, input);
      return response;
    }
  }
}

/** The session cookies refreshed here, and how long the browser keeps each. */
const REFRESHED_COOKIES = [
  { name: SESSION_COOKIE, maxAgeDays: SESSION_COOKIE_DAYS },
  { name: DEVICE_COOKIE, maxAgeDays: DEVICE_COOKIE_DAYS },
] as const;

/** Saves a refreshed session in the browser, or removes one that has ended. */
function saveSessionCookie(
  response: NextResponse,
  name: string,
  change: SessionCookieChange,
  host: string,
  maxAgeDays: number,
) {
  if (change.kind === 'set') {
    response.cookies.set(name, change.value, sessionCookieOptions(host, maxAgeDays * 86_400));
  } else if (change.kind === 'clear') {
    response.cookies.set(name, '', sessionCookieOptions(host, 0));
  }
}

/**
 * Keeps where a browser without team access was going, before the opening-soon page takes over,
 * so the team access action can go back there once the code is entered. Only a page visit (not a
 * prefetch or a form post) to a part of the site worth coming back to.
 */
function rememberReturn(
  request: NextRequest,
  response: NextResponse,
  { host, rootDomain }: { host: string; rootDomain: string },
) {
  if (request.method !== 'GET' || request.headers.has('next-router-prefetch')) return;
  const path = teamReturnPath(request.nextUrl.pathname + request.nextUrl.search);
  if (path === null) return;
  response.cookies.set(
    TEAM_RETURN_COOKIE,
    path,
    teamAccessCookieOptions(host, rootDomain, TEAM_RETURN_SECONDS),
  );
}

/** True when the request carries a team access cookie that is valid now. */
function hasTeamAccess(request: NextRequest, env: Parameters<typeof teamAccessConfig>[0]): boolean {
  const config = teamAccessConfig(env);
  if (config === undefined) return false;
  const cookie = request.cookies.get(TEAM_ACCESS_COOKIE)?.value;
  return verifyTeamAccess(cookie, config, Date.now()) !== undefined;
}

export const config = {
  matcher: [
    // Everything except API routes, Next internals, Vercel internals, well-known files and files with an extension.
    '/((?!api/|_next/|_vercel/|\\.well-known/|.*\\.[a-zA-Z0-9]+$).*)',
  ],
};
