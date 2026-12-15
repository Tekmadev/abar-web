import { type NextRequest, NextResponse } from 'next/server';

import { reportServerError } from '@/lib/report-server-error';
import { resolveQrCode } from '@/lib/restaurants/api';
import { qrRedirectPath } from '@/lib/restaurants/qr';

/**
 * A table, counter or flyer QR code (`abar.food/q/<code>`) on a phone without the app: count
 * the scan and open the restaurant's menu, with the table when the code is a table's. A code
 * not in use goes to the not-found page (`/q/unknown-code`, a 404); when the lookup fails, to a
 * page that offers to try again.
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
  return noIndex(NextResponse.redirect(new URL(target ?? '/q/unknown-code', request.nextUrl), 307));
}

function noIndex(response: NextResponse): NextResponse {
  response.headers.set('X-Robots-Tag', 'noindex');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
