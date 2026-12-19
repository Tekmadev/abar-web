import { SLUG_MAX_LENGTH, SLUG_MIN_LENGTH } from '../constants';
import { normalizeGroupCode, normalizeQrCode } from './codes';

/** The diner site. Links in QR codes, texts, emails and shares all start here. */
export const ABAR_SITE_URL = 'https://abar.food';

/** Abar on Instagram (@abar.food). The site links to it at the foot of its pages. */
export const ABAR_INSTAGRAM_URL = 'https://www.instagram.com/abar.food';

/** The app's own scheme, for links that only the app opens (`abar://q/<code>`). */
export const ABAR_APP_SCHEME = 'abar';

/** Longest table label (`dining_tables.label`). */
const MAX_TABLE_LENGTH = 30;

/**
 * A link the app or the site can open:
 * - `qr`: a table, counter or flyer QR code (`/q/<code>`), looked up with `resolve_qr_code`;
 * - `restaurant`: a restaurant's page (`/r/<slug>`), with the table from `?t=` when there is one;
 * - `reward`: one of the diner's rewards (`/rewards/<id>`);
 * - `group`: an invitation to a group order (`/g/<code>`), for `join_group_order`.
 */
export type AbarLink =
  | { kind: 'qr'; code: string }
  | { kind: 'restaurant'; slug: string; table: string | null }
  | { kind: 'reward'; id: string }
  | { kind: 'group'; code: string };

// https://abar.food or https://www.abar.food (http too, as some scanners rewrite it), or abar:/.
// The path and query follow. No other host, port or user name is an Abar link.
const LINK_PATTERN =
  /^(?:https?:\/\/(?:www\.)?abar\.food|abar:\/)(\/[^?#]*)?(?:\?([^#]*))?(?:#.*)?$/i;

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function decode(part: string): string | null {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

function tableFrom(query: string | undefined): string | null {
  for (const pair of (query ?? '').split('&')) {
    const [name, value = ''] = pair.split('=', 2);
    if (name !== 't') continue;
    const table = decode(value)?.trim() ?? '';
    return table.length > 0 && table.length <= MAX_TABLE_LENGTH ? table : null;
  }
  return null;
}

/**
 * Reads a scanned QR code, a tapped link or a deep link. `null` for anything that is not an
 * Abar link ("This isn't an Abar code"), including Abar links this version does not know, so the
 * caller never guesses. Codes, slugs and ids come back in their stored forms. Written without
 * the URL class, which React Native only partly implements.
 */
export function parseAbarLink(input: string): AbarLink | null {
  const match = LINK_PATTERN.exec(input.trim());
  if (!match) return null;
  const [, path = '', query] = match;
  const parts = path.split('/').filter((part) => part.length > 0);
  if (parts.length !== 2) return null;
  const [kind = '', raw = ''] = parts;
  const value = decode(raw);
  if (value === null) return null;

  switch (kind.toLowerCase()) {
    case 'q': {
      const code = normalizeQrCode(value);
      return code === null ? null : { kind: 'qr', code };
    }
    case 'r': {
      const slug = value.toLowerCase();
      const fits = slug.length >= SLUG_MIN_LENGTH && slug.length <= SLUG_MAX_LENGTH;
      return fits && SLUG_PATTERN.test(slug)
        ? { kind: 'restaurant', slug, table: tableFrom(query) }
        : null;
    }
    case 'rewards': {
      const id = value.toLowerCase();
      return UUID_PATTERN.test(id) ? { kind: 'reward', id } : null;
    }
    case 'g': {
      const code = normalizeGroupCode(value);
      return code === null ? null : { kind: 'group', code };
    }
    default:
      return null;
  }
}

/** The link in a table's QR code: `https://abar.food/q/<code>`. */
export function qrCodeLink(code: string): string {
  const stored = normalizeQrCode(code);
  if (stored === null) throw new Error('Not a QR code.');
  return `${ABAR_SITE_URL}/q/${stored}`;
}

/** A restaurant's page, for sharing: `https://abar.food/r/<slug>`. */
export function restaurantLink(slug: string): string {
  const link = parseAbarLink(`${ABAR_SITE_URL}/r/${slug}`);
  if (link?.kind !== 'restaurant') throw new Error('Not a restaurant slug.');
  return `${ABAR_SITE_URL}/r/${link.slug}`;
}

/** The host's link to a group order, for its QR code and for sharing: `https://abar.food/g/<code>`. */
export function groupLink(code: string): string {
  const stored = normalizeGroupCode(code);
  if (stored === null) throw new Error('Not a group code.');
  return `${ABAR_SITE_URL}/g/${stored}`;
}
