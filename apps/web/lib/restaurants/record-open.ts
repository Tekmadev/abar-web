import 'server-only';

import { after } from 'next/server';

import { readSession } from '@/lib/auth/server';
import { recordRestaurantOpen, UserApiError } from '@/lib/auth/user-api';
import { reportServerError } from '@/lib/report-server-error';

/**
 * A signed-in browser is opening a restaurant's menu: once the page is sent, save the restaurant
 * as the account's most recent one (`record_restaurant_open`), which the app's Scan tab lists.
 * So a table's QR code scanned with the phone's camera, which opens the menu on the web, counts
 * too. Nothing happens for a signed-out browser. A failure never reaches the page: an expired
 * session is ignored, anything else is reported.
 */
export async function recordOpenAfterResponse(slug: string): Promise<void> {
  const session = await readSession();
  if (session === null) return;
  after(async () => {
    try {
      await recordRestaurantOpen(session.accessToken, slug);
    } catch (error) {
      if (error instanceof UserApiError && error.failure === 'signed_out') return;
      await reportServerError(error, 'recent-restaurants');
    }
  });
}
