/** The page that follows one of the diner's orders (A7). `fresh`: right after placing it. */
export function orderPath(slug: string, orderId: string, fresh = false): string {
  return `/r/${slug}/order/${orderId}${fresh ? '?new=1' : ''}`;
}
