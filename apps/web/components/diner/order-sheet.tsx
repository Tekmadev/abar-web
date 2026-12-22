'use client';

import {
  MAX_ITEM_QUANTITY,
  MAX_ORDER_NOTES_LENGTH,
  MAX_TABLE_LABEL_LENGTH,
} from '@tekmadev/abar-shared/constants';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import type { PlaceOrderInput } from '@tekmadev/abar-shared/schemas';
import { HandCoins, MapPin, ShoppingBag } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Sheet } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { StatusIcon } from '@/components/ui/status-icon';
import { TextArea } from '@/components/ui/text-area';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { track } from '@/lib/analytics/client';
import { placeOrderAction, type PlaceOrderActionResult } from '@/lib/orders/actions';
import { orderPath } from '@/lib/orders/paths';
import {
  newIdempotencyKey,
  NO_PROBLEMS,
  type OrderProblems,
  orderProblems,
} from '@/lib/orders/problems';
import { clearCart } from '@/lib/restaurants/cart';
import { formatMoney } from '@/lib/restaurants/labels';
import { type OrderLineView, orderSubtotalCents } from '@/lib/restaurants/order-lines';

export interface OrderSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  views: readonly OrderLineView[];
  currency: string;
  onChangeQuantity: (key: string, quantity: number) => void;
  onClear: () => void;
  restaurantSlug: string;
  /** The table from the QR code the diner scanned (`?t=12`), or null. */
  table: string | null;
}

/**
 * A6: the diner's order, their table and notes for the kitchen, and "Place order". The server
 * prices it again and checks everything (`placeOrderAction`); what it finds to fix shows where
 * the diner fixes it: under a dish, on the table field, or at the top for the whole order.
 */
export function OrderSheet({
  open,
  onOpenChange,
  views,
  currency,
  onChangeQuantity,
  onClear,
  restaurantSlug,
  table,
}: OrderSheetProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tableText, setTableText] = useState(table ?? '');
  const [editingTable, setEditingTable] = useState(table === null);
  const [notes, setNotes] = useState('');
  const [problems, setProblems] = useState<OrderProblems>(NO_PROBLEMS);
  const [failure, setFailure] = useState<string | null>(null);
  // Once the order went through, the sheet keeps showing it while the order page opens.
  const [sent, setSent] = useState<readonly OrderLineView[] | null>(null);
  // One key per checkout attempt, kept until it works: a retry never places a second order.
  const keyRef = useRef<string | null>(null);
  const tableRef = useRef<HTMLInputElement>(null);
  const tableId = useId();

  const shown = sent ?? views;
  const busy = pending || sent !== null;
  const price = formatMoney(orderSubtotalCents(shown), currency);

  // A table the server could not use: open the field and put the diner in it, once the field
  // takes input again.
  useEffect(() => {
    if (problems.table !== null && !busy) tableRef.current?.focus();
  }, [problems.table, busy]);

  // Next keeps the menu in the document, hidden, while the order page shows, and brings it back
  // when the diner returns: by then this order is sent, so the sheet closes and starts afresh.
  useEffect(() => {
    if (sent === null) return;
    return () => {
      setSent(null);
      setNotes('');
      keyRef.current = null;
      onOpenChange(false);
    };
  }, [sent, onOpenChange]);

  const place = () => {
    if (busy || views.length === 0) return;
    if (views.some((view) => !view.price.ok)) {
      setFailure(t('cart.itemsChanged'));
      return;
    }
    const typed = tableText.trim();
    const note = notes.trim();
    const input: PlaceOrderInput = {
      restaurantSlug,
      tableId: null,
      tableLabel: typed === '' ? undefined : typed,
      channel: 'web',
      lines: views.map(({ line }) => ({
        itemId: line.itemId,
        variantId: line.variantId,
        optionIds: [...line.optionIds],
        quantity: line.quantity,
      })),
      notes: note === '' ? undefined : note,
      idempotencyKey: (keyRef.current ??= newIdempotencyKey()),
    };
    const lineKeys = views.map((view) => view.line.key);
    const placing = views;
    setFailure(null);
    setProblems(NO_PROBLEMS);
    startTransition(async () => {
      let result: PlaceOrderActionResult | null = null;
      try {
        result = await placeOrderAction(input);
      } catch {
        // The request never reached the server, or its answer never came back.
      }
      if (result?.ok) {
        flushSync(() => {
          setSent(placing);
        });
        clearCart();
        track('order_placed', {
          restaurant: restaurantSlug,
          lines: input.lines.length,
          items: input.lines.reduce((sum, line) => sum + line.quantity, 0),
          table: typed === '' ? 'none' : typed === table ? 'qr' : 'typed',
          has_notes: note !== '',
        });
        router.push(orderPath(restaurantSlug, result.orderId, { fresh: true }));
        return;
      }
      if (result !== null && 'issues' in result) {
        const found = orderProblems(result.issues, lineKeys);
        if (found.table !== null) setEditingTable(true);
        setProblems(found);
        if (found.lines.size > 0 && found.order.length === 0) setFailure(t('cart.itemsChanged'));
      } else {
        setFailure(
          result?.error === 'too_many_attempts' ? t('cartIssue.too_many_orders') : t('cart.failed'),
        );
      }
      track('order_failed', {
        restaurant: restaurantSlug,
        error: result === null ? 'network' : 'issues' in result ? 'issues' : result.error,
        issues: result !== null && 'issues' in result ? result.issues.map((i) => i.code) : [],
      });
    });
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('cart.title')}
      footer={
        shown.length === 0 ? undefined : (
          <Button
            size="lg"
            fullWidth
            disabled={busy}
            aria-busy={busy || undefined}
            leadingIcon={busy ? <Spinner /> : undefined}
            onClick={place}
          >
            {busy ? t('cart.sending') : t('cart.placeOrder', { price })}
          </Button>
        )
      }
    >
      {shown.length === 0 ? (
        <p className="flex items-center gap-2 text-body text-muted">
          <ShoppingBag aria-hidden="true" className="size-5" />
          {t('cartIssue.cart_empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {failure === null && problems.order.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              {problems.order.map((text) => (
                <Banner key={text} tone="danger" title={text} />
              ))}
              {failure === null ? null : <Banner tone="danger" title={failure} />}
            </div>
          )}

          <div className="flex flex-col">
            <ul className="flex flex-col">
              {shown.map((view, index) => (
                <OrderLine
                  key={view.line.key}
                  view={view}
                  currency={currency}
                  problem={problems.lines.get(view.line.key) ?? null}
                  divider={index > 0}
                  disabled={busy}
                  onChangeQuantity={onChangeQuantity}
                />
              ))}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <TextButton size="touch" onClick={onClear} disabled={busy}>
                {t('cart.clear')}
              </TextButton>
              <p className="flex items-baseline gap-2 text-ink">
                <span className="text-small text-muted">{t('cart.subtotal')}</span>
                <span className="font-heading text-h3 tabular-nums">{price}</span>
              </p>
            </div>
          </div>

          {editingTable || table === null ? (
            <TextInput
              ref={tableRef}
              label={t('cart.tableLabel')}
              value={tableText}
              maxLength={MAX_TABLE_LABEL_LENGTH}
              autoComplete="off"
              enterKeyHint="done"
              disabled={busy}
              error={problems.table ?? undefined}
              onChange={(event) => {
                setTableText(event.target.value);
                if (problems.table !== null) setProblems({ ...problems, table: null });
              }}
            />
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p id={tableId} className="flex items-center gap-2 font-semibold text-ink">
                <MapPin aria-hidden="true" className="size-5" />
                {t('cart.table', { table })}
              </p>
              <TextButton
                size="touch"
                disabled={busy}
                aria-describedby={tableId}
                onClick={() => {
                  setEditingTable(true);
                }}
              >
                {t('cart.change')}
              </TextButton>
            </div>
          )}

          <TextArea
            label={t('cart.notesLabel')}
            placeholder={t('cart.notesPlaceholder')}
            hint={t('cart.allergyHint')}
            optional
            rows={2}
            maxLength={MAX_ORDER_NOTES_LENGTH}
            value={notes}
            disabled={busy}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />

          <div className="flex items-start gap-3">
            <HandCoins aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink" />
            <p className="flex flex-col">
              <span className="font-semibold text-ink">{t('cart.payAtTable')}</span>
              <span className="text-small text-muted">{t('cart.payAtTableBody')}</span>
            </p>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function OrderLine({
  view,
  currency,
  problem,
  divider,
  disabled,
  onChangeQuantity,
}: {
  view: OrderLineView;
  currency: string;
  /** What the server found wrong with this line, if anything. */
  problem: string | null;
  divider: boolean;
  disabled: boolean;
  onChangeQuantity: (key: string, quantity: number) => void;
}) {
  const name = view.name ?? t('cartIssue.item_not_found');
  // A dish no longer on the menu says so once, as its name.
  const reason = problem ?? (view.price.ok || view.name === null ? null : view.price.reason);
  return (
    <li className={divider ? 'border-t border-line py-3' : 'py-3'}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-32 flex-1 flex-col gap-0.5">
          <p className="font-semibold wrap-anywhere text-ink">{name}</p>
          {view.choices === null ? null : <p className="text-small text-muted">{view.choices}</p>}
          {view.price.ok ? (
            <p className="text-small text-ink tabular-nums">
              {formatMoney(view.price.cents, currency)}
            </p>
          ) : null}
          {reason === null ? null : (
            <p className="flex items-start gap-1.5 text-small font-semibold text-danger">
              <StatusIcon tone="danger" className="size-4" />
              {reason}
            </p>
          )}
        </div>
        {disabled ? (
          <p className="pt-1 text-small text-muted tabular-nums">
            {tPlural('cart.itemCount', view.line.quantity)}
          </p>
        ) : (
          <QuantityStepper
            itemName={name}
            quantity={view.line.quantity}
            max={MAX_ITEM_QUANTITY}
            countLabel={(count) => tPlural('cart.itemCount', count)}
            onChange={(quantity) => {
              onChangeQuantity(view.line.key, quantity);
            }}
          />
        )}
      </div>
    </li>
  );
}
