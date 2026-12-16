import { MergeTicketToken } from '@tekmadev/abar-shared/schemas';

/**
 * Connecting Google to a phone account that already exists (docs/DATA_MODEL.md, "Linking Google
 * to a phone account"). A diner signed in only with Google types a number that already has an
 * account: the server makes a merge ticket as the Google account, keeps it in this cookie, and
 * texts a sign-in code to the number. When that code is right, the diner is signed in to the
 * phone account, which redeems the ticket and takes over the Google sign-in.
 *
 * The cookie is httpOnly and lasts as long as the ticket (10 minutes). It names the number and
 * the Google account it was made for, so the code for another number, or another session, signs
 * in as usual and links nothing.
 */

export const LINK_COOKIE = 'abar_link';
/** As long as a merge ticket lives (`create_merge_ticket`). */
export const LINK_SECONDS = 10 * 60;

/**
 * What the last link gave (`1` connected, `0` not), for a minute: when the account the diner
 * signed in to already has this restaurant's gift, the claim page goes straight to it, and says
 * there whether Google was connected (`?google=`).
 */
export const LINKED_COOKIE = 'abar_google_linked';
export const LINKED_SECONDS = 60;

export interface PendingLink {
  /** The merge ticket's token (64 hex digits). */
  token: string;
  /** The number the sign-in code went to, E.164. */
  phone: string;
  /** The Google-only account that made the ticket. */
  userId: string;
}

const E164 = /^\+[1-9]\d{6,14}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeLink(link: PendingLink): string {
  return Buffer.from(JSON.stringify([link.token, link.phone, link.userId]), 'utf8').toString(
    'base64url',
  );
}

/** The pending link in the cookie, or null when there is none or it is not one. */
export function decodeLink(value: string | undefined): PendingLink | null {
  if (value === undefined || value.length > 512) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 3) return null;
    const [token, phone, userId] = parsed as unknown[];
    if (!MergeTicketToken.safeParse(token).success) return null;
    if (typeof phone !== 'string' || !E164.test(phone)) return null;
    if (typeof userId !== 'string' || !UUID.test(userId)) return null;
    return { token: token as string, phone, userId };
  } catch {
    return null;
  }
}

/** True when `link` was made for this number by this account. */
export function linkMatches(
  link: PendingLink | null,
  phone: string,
  userId: string | undefined,
): link is PendingLink {
  return link !== null && link.phone === phone && link.userId === userId;
}
