/**
 * Where a browser was going when the opening-soon page stopped it (team access before launch).
 * A teammate who scans a table's QR code on a phone without team access lands on the
 * opening-soon page, and the address would be lost. proxy.ts keeps it in a short-lived cookie
 * instead, and once the code is entered at /access (lib/access/action.ts) the browser goes back
 * to it rather than to the list of what to test.
 *
 * Nothing on the public page changes or hints at /access. The cookie holds only a path on this
 * site, in the areas that exist after launch, so it can never send anyone to another site, and
 * it is read only by the team access action.
 */

/** Name of the cookie. */
export const TEAM_RETURN_COOKIE = 'abar_team_return';

/** How long the browser keeps it: time enough to find the code and type it. */
export const TEAM_RETURN_SECONDS = 60 * 60;

/** Longer paths are not kept: no address worth coming back to is anywhere near this long. */
const MAX_LENGTH = 300;

/**
 * The parts of the site worth coming back to: a restaurant (`/r/<slug>`, with `?t=` for its
 * table), a QR code (`/q/<code>`), a group's link (`/g/<code>`), a reward (`/rewards/<id>`), the Orders screen and the
 * dashboard. Sign-in addresses (`/auth/...`) are left out: they carry one-time codes.
 */
const KEPT_AREAS = ['/r/', '/q/', '/g/', '/rewards/', '/orders', '/dashboard'] as const;

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function inKeptArea(path: string): boolean {
  return KEPT_AREAS.some((area) =>
    area.endsWith('/')
      ? path.startsWith(area) && path.length > area.length
      : path === area || path.startsWith(`${area}/`) || path.startsWith(`${area}?`),
  );
}

/**
 * The path and query to come back to (`/r/bella-casa?t=12`), or null when this address is not
 * one to keep. Also checks a value read back from the cookie, so a changed cookie can only ever
 * name a path on this site: one leading slash, no backslash, no spaces or control characters.
 */
export function teamReturnPath(path: string | undefined): string | null {
  if (path === undefined || path.length > MAX_LENGTH) return null;
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  if (/[\\\s]/.test(path) || hasControlCharacter(path)) return null;
  return inKeptArea(path) ? path : null;
}
