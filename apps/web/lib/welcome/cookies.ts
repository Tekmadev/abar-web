/**
 * Small cookies of the diner pages. Neither holds anything about the person.
 *
 * - `abar_qr`: the table, counter or flyer code the diner scanned last (`/q/<code>`), so a
 *   welcome gift claimed soon after records where it came from. httpOnly; two hours.
 * - `abar_app_banner`: the "Get the app" banner was dismissed. Set by the page's script and
 *   read on the server, so a dismissed banner does not flash back; seven days.
 */
export const QR_SOURCE_COOKIE = 'abar_qr';
export const QR_SOURCE_SECONDS = 2 * 60 * 60;

export const APP_BANNER_COOKIE = 'abar_app_banner';
export const APP_BANNER_DISMISS_DAYS = 7;

/** The `document.cookie` line that dismisses the banner for seven days. */
export function appBannerDismissCookie(secure: boolean): string {
  const maxAge = APP_BANNER_DISMISS_DAYS * 24 * 60 * 60;
  return `${APP_BANNER_COOKIE}=1; Max-Age=${String(maxAge)}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}`;
}
