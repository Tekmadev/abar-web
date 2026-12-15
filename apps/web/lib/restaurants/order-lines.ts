import { t } from '@tekmadev/abar-shared/copy';
import { findItem, priceCart } from '@tekmadev/abar-shared/rules';
import type { PublishedMenu } from '@tekmadev/abar-shared/schemas';

import type { CartLine } from './cart';
import { issueText } from './labels';

// Kept apart from the order sheet, so the menu page can show the order bar's total without
// loading the sheet (and its dialog code) before the diner opens it.

/** One line of the order, in words: the dish, its choices and its price right now. */
export interface OrderLineView {
  readonly line: CartLine;
  /** The dish's name, or null when it is no longer on the menu. */
  readonly name: string | null;
  /** "With Large, Mushrooms", or null without choices. */
  readonly choices: string | null;
  /** The line's price, or why it cannot be ordered right now. */
  readonly price: { ok: true; cents: number } | { ok: false; reason: string };
}

/** Each line priced with the shared rules against the menu on screen at `now`. */
export function orderLines(
  menu: PublishedMenu,
  lines: readonly CartLine[],
  now: Date,
): OrderLineView[] {
  return lines.map((line) => {
    const found = findItem(menu, line.itemId);
    const priced = priceCart(
      menu,
      [
        {
          itemId: line.itemId,
          variantId: line.variantId,
          optionIds: [...line.optionIds],
          quantity: line.quantity,
        },
      ],
      now,
    );
    const price: OrderLineView['price'] = priced.ok
      ? { ok: true, cents: priced.subtotalCents }
      : { ok: false, reason: priced.issues[0] ? issueText(priced.issues[0]) : '' };
    if (found === undefined) return { line, name: null, choices: null, price };
    const { item } = found;
    const names = [
      item.variants.find((variant) => variant.id === line.variantId)?.name,
      ...line.optionIds.map(
        (id) =>
          item.modifier_groups.flatMap((group) => group.options).find((option) => option.id === id)
            ?.name,
      ),
    ].filter((name): name is string => name !== undefined);
    return {
      line,
      name: item.name,
      choices: names.length === 0 ? null : t('cart.lineChoices', { choices: names.join(', ') }),
      price,
    };
  });
}

/** The running total of the lines that can be ordered now; the server prices the order itself. */
export function orderSubtotalCents(views: readonly OrderLineView[]): number {
  return views.reduce((sum, view) => sum + (view.price.ok ? view.price.cents : 0), 0);
}
