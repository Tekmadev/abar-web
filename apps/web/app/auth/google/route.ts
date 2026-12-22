import { connection, type NextRequest, NextResponse } from 'next/server';

import {
  codeChallenge,
  encodeGoogleFlow,
  GOOGLE_FLOW_COOKIE,
  GOOGLE_FLOW_SECONDS,
  newCodeVerifier,
  safeNext,
} from '@/lib/auth/google';
import { googleAuthorizeUrl } from '@/lib/auth/gotrue';
import { sessionCookieOptions } from '@/lib/auth/session';
import { readAuthEnv } from '@/lib/env/auth';

/**
 * "Continue with Google" where a guest signs up (`/auth/google?next=/r/<slug>/order/<id>/claim`):
 * sends the browser to Google through Supabase Auth, with a PKCE challenge. The verifier waits in a
 * ten-minute httpOnly cookie for /auth/callback. Not found while ABAR_GOOGLE_SIGN_IN is off.
 */
export async function GET(request: NextRequest) {
  // Always at request time: never a 404 frozen at build time while the switch was off.
  await connection();
  if (!readAuthEnv().ABAR_GOOGLE_SIGN_IN) {
    return new NextResponse(null, { status: 404 });
  }
  const next = safeNext(request.nextUrl.searchParams.get('next'));
  if (next === null) return new NextResponse(null, { status: 400 });

  const verifier = newCodeVerifier();
  const callback = new URL('/auth/callback', request.nextUrl.origin).toString();
  const target = googleAuthorizeUrl(callback, codeChallenge(verifier));
  if (target === null) {
    return NextResponse.redirect(new URL(`${next}?google=failed`, request.nextUrl), 303);
  }
  const response = NextResponse.redirect(target, 303);
  response.cookies.set(GOOGLE_FLOW_COOKIE, encodeGoogleFlow({ verifier, next }), {
    ...sessionCookieOptions(request.headers.get('host') ?? request.nextUrl.host),
    maxAge: GOOGLE_FLOW_SECONDS,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
