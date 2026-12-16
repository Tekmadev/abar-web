import { connection, type NextRequest, NextResponse } from 'next/server';

import { decodeGoogleFlow, GOOGLE_FLOW_COOKIE } from '@/lib/auth/google';
import { exchangeAuthCode } from '@/lib/auth/gotrue';
import { LINKED_COOKIE } from '@/lib/auth/link';
import {
  decodeSession,
  encodeSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from '@/lib/auth/session';
import { readAuthEnv } from '@/lib/env/auth';
import { mergeAnonymousOrders } from '@/lib/orders/anonymous';
import { reportServerError } from '@/lib/report-server-error';

/**
 * Where Google's sign-in comes back (through Supabase Auth): swaps the code and the PKCE
 * verifier for a session, saves it, moves over any orders placed anonymously before, and returns
 * to the claim page, which then asks for the mobile number. When anything fails the claim page
 * says so (`?google=failed`); when the diner turned Google down, it simply opens again.
 */
export async function GET(request: NextRequest) {
  // Always at request time: never a 404 frozen at build time while the switch was off.
  await connection();
  if (!readAuthEnv().ABAR_GOOGLE_SIGN_IN) {
    return new NextResponse(null, { status: 404 });
  }
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const flow = decodeGoogleFlow(request.cookies.get(GOOGLE_FLOW_COOKIE)?.value);
  const code = request.nextUrl.searchParams.get('code');
  const refused = request.nextUrl.searchParams.get('error') === 'access_denied';

  let destination = flow === null ? '/' : flow.next;
  let sessionValue: string | null = null;
  if (flow !== null && code !== null && code !== '') {
    const result = await exchangeAuthCode(code, flow.verifier);
    if (result.ok) {
      sessionValue = encodeSession(result.value);
      // Orders placed before signing in, with an anonymous session, come along.
      const before = decodeSession(request.cookies.get(SESSION_COOKIE)?.value);
      await mergeAnonymousOrders(before, result.value, 'welcome');
    } else if (result.error === 'unavailable') {
      await reportServerError(new Error('Google sign-in: the code exchange failed.'), 'welcome');
    }
  }
  if (flow !== null && sessionValue === null && !refused)
    destination = `${flow.next}?google=failed`;

  const response = NextResponse.redirect(new URL(destination, request.nextUrl), 303);
  response.cookies.set(GOOGLE_FLOW_COOKIE, '', sessionCookieOptions(host, 0));
  if (sessionValue !== null) {
    response.cookies.set(SESSION_COOKIE, sessionValue, sessionCookieOptions(host));
    // A new sign-in: what an earlier Google link gave no longer applies.
    response.cookies.set(LINKED_COOKIE, '', sessionCookieOptions(host, 0));
  }
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
