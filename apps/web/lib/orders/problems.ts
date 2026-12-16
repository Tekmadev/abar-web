import { t, tPlural } from '@tekmadev/abar-shared/copy';
import type { PlaceOrderIssue } from '@tekmadev/abar-shared/schemas';

/** One problem `place_order` found, in the shared cart words. */
export function orderIssueText(issue: PlaceOrderIssue): string {
  switch (issue.code) {
    case 'too_few_options':
      return tPlural('cartIssue.too_few_options', issue.min ?? 1);
    case 'too_many_options':
      return tPlural('cartIssue.too_many_options', issue.max ?? 1);
    case 'not_available_now':
      return t('cartIssue.not_available_now', { section: issue.section ?? '' });
    default:
      return t(`cartIssue.${issue.code}`);
  }
}

/** What to show where, after `place_order` said no. */
export interface OrderProblems {
  /** The first problem of each line, by the line's cart key. */
  readonly lines: ReadonlyMap<string, string>;
  /** A problem with the table, shown on the table field. */
  readonly table: string | null;
  /** Problems with the whole order, each said once. */
  readonly order: readonly string[];
}

export const NO_PROBLEMS: OrderProblems = { lines: new Map(), table: null, order: [] };

/**
 * Sorts the problems by where the diner fixes them. `lineKeys` are the cart keys of the lines
 * sent, in the order they were sent: a problem's `line` is an index into them.
 */
export function orderProblems(
  issues: readonly PlaceOrderIssue[],
  lineKeys: readonly string[],
): OrderProblems {
  const lines = new Map<string, string>();
  let table: string | null = null;
  const order: string[] = [];
  for (const issue of issues) {
    const text = orderIssueText(issue);
    const key = issue.line >= 0 ? lineKeys[issue.line] : undefined;
    if (key !== undefined) {
      if (!lines.has(key)) lines.set(key, text);
    } else if (issue.code === 'table_not_found' || issue.code === 'table_required') {
      table ??= text;
    } else if (!order.includes(text)) {
      order.push(text);
    }
  }
  return { lines, table, order };
}

/**
 * A fresh UUID for one checkout attempt, so a retried request never places a second order.
 * `crypto.randomUUID` needs a secure page; a phone on the local network in development has none.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
