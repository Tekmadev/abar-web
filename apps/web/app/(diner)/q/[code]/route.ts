import { normalizeQrCode } from '@tekmadev/abar-shared/rules';
import { type NextRequest, NextResponse } from 'next/server';

import { sessionCookieOptions } from '@/lib/auth/session';
import { reportServerError } from '@/lib/report-server-error';
import { resolveQrCode } from '@/lib/restaurants/api';
import { qrRedirectPath } from '@/lib/restaurants/qr';
import { QR_SOURCE_COOKIE, QR_SOURCE_SECONDS } from '@/lib/welcome/cookies';

/**
 * A table, counter or flyer QR code (`abar.food/q/<code>`) on a phone without the app: count
 * the scan and open the restaurant's menu, with the table when the code is a table's. A code
 * not in use goes to the not-found page (`/q/unknown-code`, a 404); when the lookup fails, to a
 * page that offers to try again. A code in use is kept for two hours in a cookie, so a welcome
 * gift claimed from that menu records it (`claim_welcome` ignores another restaurant's code).
 */
export async function GET(request: NextRequest, { params }: RouteContext<'/q/[code]'>) {
  const { code } = await params;
  let target: string | null;
  try {
    const resolved = await resolveQrCode(code);
    target = resolved === null ? null : qrRedirectPath(resolved);
  } catch (error) {
    await reportServerError(error, 'qr-code');
    const retry = new URL('/q/unavailable', request.nextUrl);
    retry.searchParams.set('code', code);
    return noIndex(NextResponse.redirect(retry, 307));
  }
  // 307: the same code may later point to another table or restaurant, or come into use.
  const response = NextResponse.redirect(
    new URL(target ?? '/q/unknown-code', request.nextUrl),
    307,
  );
  const stored = normalizeQrCode(code);
  if (target !== null && stored !== null) {
    response.cookies.set(QR_SOURCE_COOKIE, stored, {
      ...sessionCookieOptions(request.headers.get('host') ?? request.nextUrl.host),
      maxAge: QR_SOURCE_SECONDS,
    });
  }
  return noIndex(response);
}

function noIndex(response: NextResponse): NextResponse {
  response.headers.set('X-Robots-Tag', 'noindex');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
