'use client';

import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { ShoppingBag } from 'lucide-react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Sheet } from '@/components/ui/sheet';
import { formatMoney } from '@/lib/restaurants/labels';
import { type OrderLineView, orderSubtotalCents } from '@/lib/restaurants/order-lines';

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
