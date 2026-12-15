'use client';

import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { findItem, priceCart } from '@tekmadev/abar-shared/rules';
import type { PublishedMenu } from '@tekmadev/abar-shared/schemas';
import { ShoppingBag } from 'lucide-react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Sheet } from '@/components/ui/sheet';
import type { CartLine } from '@/lib/restaurants/cart';
import { formatMoney, issueText } from '@/lib/restaurants/labels';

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

export interface OrderSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  views: readonly OrderLineView[];
  currency: string;
  onChangeQuantity: (key: string, quantity: number) => void;
  onClear: () => void;
}

/** The diner's list, to show their server until ordering from the phone opens (W6). */
export function OrderSheet({
  open,
  onOpenChange,
  views,
  currency,
  onChangeQuantity,
  onClear,
}: OrderSheetProps) {
  const subtotal = orderSubtotalCents(views);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('cart.title')}
      footer={
        views.length === 0 ? undefined : (
          <div className="flex items-center justify-between gap-3">
            <Button variant="tertiary" onClick={onClear}>
              {t('cart.clear')}
            </Button>
            <p className="flex items-baseline gap-2 text-ink">
              <span className="text-small text-muted">{t('cart.subtotal')}</span>
              <span className="font-heading text-h3">{formatMoney(subtotal, currency)}</span>
            </p>
          </div>
        )
      }
    >
      {views.length === 0 ? (
        <p className="flex items-center gap-2 text-body text-muted">
          <ShoppingBag aria-hidden="true" className="size-5" />
          {t('cartIssue.cart_empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <Banner tone="info" title={t('cart.orderingNotOpen')} />
          <ul className="flex flex-col">
            {views.map((view, index) => {
              const name = view.name ?? t('cartIssue.item_not_found');
              return (
                <li
                  key={view.line.key}
                  className={index > 0 ? 'border-t border-line py-3' : 'py-3'}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <p className="font-semibold text-ink">{name}</p>
                      {view.choices === null ? null : (
                        <p className="text-small text-muted">{view.choices}</p>
                      )}
                      {view.price.ok ? (
                        <p className="text-small text-ink">
                          {formatMoney(view.price.cents, currency)}
                        </p>
                      ) : view.name === null ? null : (
                        // A dish no longer on the menu says so once, as its name.
                        <p className="text-small font-semibold text-danger">{view.price.reason}</p>
                      )}
                    </div>
                    <QuantityStepper
                      itemName={name}
                      quantity={view.line.quantity}
                      max={MAX_ITEM_QUANTITY}
                      countLabel={(count) => tPlural('cart.itemCount', count)}
                      onChange={(quantity) => {
                        onChangeQuantity(view.line.key, quantity);
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
