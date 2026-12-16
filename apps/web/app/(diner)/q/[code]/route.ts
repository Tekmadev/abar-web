import { type NextRequest, NextResponse } from 'next/server';

import { sessionCookieOptions } from '@/lib/auth/session';
import { openQrCode } from '@/lib/restaurants/open-qr';
import { QR_SOURCE_COOKIE, QR_SOURCE_SECONDS } from '@/lib/welcome/cookies';

/**
 * A table, counter or flyer QR code (`abar.food/q/<code>`) on a phone without the app: count
 * the scan and open the restaurant's menu, with the table when the code is a table's
 * (`openQrCode`). A code not in use goes to the not-found page (`/q/unknown-code`, a 404); when
 * the lookup fails, to a page that offers to try again. A code in use is kept for two hours in a
 * cookie, so a welcome gift claimed from that menu records it (`claim_welcome` ignores another
 * restaurant's code).
 */
export async function GET(request: NextRequest, { params }: RouteContext<'/q/[code]'>) {
  const { code } = await params;
  const { path, keep } = await openQrCode(code);
  // 307: the same code may later point to another table or restaurant, or come into use.
  const response = NextResponse.redirect(new URL(path, request.nextUrl), 307);
  if (keep !== null) {
    response.cookies.set(QR_SOURCE_COOKIE, keep, {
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
