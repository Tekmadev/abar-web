import { isValidSlug } from '@/lib/slug';

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isOrderId(value: string): boolean {
  return ORDER_ID.test(value);
}

/** How claiming what the order gives went, for its page: `failed` leaves the button to try again. */
export type ClaimNote = 'claimed' | 'failed';

export interface OrderPathNotes {
  /** Right after placing it. */
  fresh?: boolean;
  claim?: ClaimNote | null;
  /** Right after connecting Google to the account: whether it worked. */
  googleLinked?: boolean | null;
}

/** The page that follows one of the diner's orders (A7), and what just happened, if anything. */
export function orderPath(
  slug: string,
  orderId: string,
  { fresh = false, claim = null, googleLinked = null }: OrderPathNotes = {},
): string {
  const query = [
    ...(fresh ? ['new=1'] : []),
    ...(claim === null ? [] : [`claim=${claim}`]),
    ...(googleLinked === null ? [] : [`google=${googleLinked ? 'linked' : 'not_linked'}`]),
  ];
  return `/r/${slug}/order/${orderId}${query.length === 0 ? '' : `?${query.join('&')}`}`;
}

/** The notes as the page reads them back from its address. */
export function readOrderNotes(
  query: Record<string, string | string[] | undefined>,
): Required<OrderPathNotes> {
  const { claim, google } = query;
  return {
    fresh: query.new === '1',
    claim: claim === 'claimed' || claim === 'failed' ? claim : null,
    googleLinked: google === 'linked' ? true : google === 'not_linked' ? false : null,
  };
}

/** Signing up for what an order gives: the welcome gift, and its points (A2). */
export function orderClaimPath(slug: string, orderId: string): string {
  return `${orderPath(slug, orderId)}/claim`;
}

/** The same path when it is one of those on this site, else null. */
export function readOrderClaimPath(value: string): string | null {
  const match = /^\/r\/([^/]+)\/order\/([^/]+)\/claim$/.exec(value);
  const [, slug, id] = match ?? [];
  return slug !== undefined && id !== undefined && isValidSlug(slug) && isOrderId(id)
    ? orderClaimPath(slug, id)
    : null;
}
