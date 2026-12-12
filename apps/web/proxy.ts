import { type NextRequest, NextResponse } from 'next/server';

import { readProxyEnv } from '@/lib/env/proxy';
import { publicEnv } from '@/lib/env/public';
import { resolveRoute } from '@/lib/routing/areas';
import { isPrelaunch, resolvePrelaunchRoute } from '@/lib/routing/prelaunch';

/**
 * Host-based routing (build plan section 5). Auth guards join this in W2;
 * they stay optimistic here and are always re-checked on the server.
 * Before launch, the public site shows only the opening-soon page (see lib/routing/prelaunch.ts).
 */
export function proxy(request: NextRequest): NextResponse {
  const env = readProxyEnv();
  const input = {
    host: request.headers.get('host') ?? request.nextUrl.host,
    pathname: request.nextUrl.pathname,
    rootDomain: publicEnv.NEXT_PUBLIC_ROOT_DOMAIN,
  };
  const decision = isPrelaunch({ vercelEnv: env.VERCEL_ENV, flag: env.ABAR_PRELAUNCH })
    ? resolvePrelaunchRoute(input)
    : resolveRoute(input);

  switch (decision.kind) {
    case 'next':
      return NextResponse.next();
    case 'rewrite': {
      const url = request.nextUrl.clone();
      url.pathname = decision.pathname;
      return NextResponse.rewrite(url);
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

export const config = {
  matcher: [
    // Everything except API routes, Next internals, Vercel internals, well-known files and files with an extension.
    '/((?!api/|_next/|_vercel/|\\.well-known/|.*\\.[a-zA-Z0-9]+$).*)',
  ],
};
