import { type NextRequest, NextResponse } from 'next/server';

import { teamAccessConfig } from '@/lib/access/config';
import { TEAM_ACCESS_COOKIE, verifyTeamAccess } from '@/lib/access/token';
import {
  SESSION_COOKIE,
  type SessionCookieChange,
  sessionCookieChange,
} from '@/lib/auth/proxy-refresh';
import { sessionCookieOptions } from '@/lib/auth/session';
import { readProxyEnv } from '@/lib/env/proxy';
import { publicEnv } from '@/lib/env/public';
import { resolveRoute } from '@/lib/routing/areas';
import { isPrelaunch, resolvePrelaunchRoute } from '@/lib/routing/prelaunch';

/**
 * Host-based routing (build plan section 5). Auth guards join this in W2;
 * they stay optimistic here and are always re-checked on the server.
 * Before launch, the public site shows only the opening-soon page (see lib/routing/prelaunch.ts),
 * except to a browser with a valid team access cookie (lib/access), which gets the whole site.
 * A diner's session about to expire is refreshed here, before the page reads it (lib/auth).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const env = readProxyEnv();
  const input = {
    host: request.headers.get('host') ?? request.nextUrl.host,
    pathname: request.nextUrl.pathname,
    rootDomain: publicEnv.NEXT_PUBLIC_ROOT_DOMAIN,
  };
  const gated =
    isPrelaunch({ vercelEnv: env.VERCEL_ENV, flag: env.ABAR_PRELAUNCH }) &&
    !hasTeamAccess(request, env);
  const decision = gated ? resolvePrelaunchRoute(input) : resolveRoute(input);

  switch (decision.kind) {
    case 'next':
    case 'rewrite': {
      const change = await sessionCookieChange(
        request.cookies.get(SESSION_COOKIE)?.value,
        Date.now(),
      );
      // The page reads the request's cookies: give it the refreshed session, or none.
      if (change.kind === 'set') request.cookies.set(SESSION_COOKIE, change.value);
      if (change.kind === 'clear') request.cookies.delete(SESSION_COOKIE);
      const forward = { request: { headers: request.headers } };
      let response: NextResponse;
      if (decision.kind === 'next') {
        response = NextResponse.next(forward);
      } else {
        const url = request.nextUrl.clone();
        url.pathname = decision.pathname;
        response = NextResponse.rewrite(url, forward);
      }
      saveSessionCookie(response, change, input.host);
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
      return NextResponse.redirect(url, decision.temporary ? 307 : 308);
    }
  }
}

/** Saves a refreshed session in the browser, or removes one that has ended. */
function saveSessionCookie(response: NextResponse, change: SessionCookieChange, host: string) {
  if (change.kind === 'set') {
    response.cookies.set(SESSION_COOKIE, change.value, sessionCookieOptions(host));
  } else if (change.kind === 'clear') {
    response.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(host, 0));
  }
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
