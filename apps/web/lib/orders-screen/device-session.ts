/**
 * An Orders screen's own sign-in (docs/DATA_MODEL.md, "Orders screens"): an anonymous Supabase
 * Auth session that an owner or manager tied to their restaurant once. It lives in its own
 * httpOnly cookie, apart from a person's `abar_session`, so the screen stays on when the owner
 * who set it up signs out, and a person signing in on the tablet does not end it. Host-only:
 * orders.abar.food in production.
 */
export const DEVICE_COOKIE = 'abar_device';

/** How long the browser keeps the cookie; every refresh of the session saves it again. */
export const DEVICE_COOKIE_DAYS = 180;

/**
 * The page's scripts get the screen's access token for Realtime when it has at least this long
 * left, else a refreshed one: Realtime asks again on every heartbeat (25 seconds).
 */
export const REALTIME_TOKEN_MIN_SECONDS = 5 * 60;
