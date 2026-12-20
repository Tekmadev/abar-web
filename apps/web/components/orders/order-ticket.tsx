'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import {
  kitchenNextStep,
  type KitchenOrderStage,
  kitchenOrderStage,
} from '@tekmadev/abar-shared/rules';
import type { PlacedOrder } from '@tekmadev/abar-shared/schemas';
import { Bell, Check, ChefHat, CircleCheck, CircleX, PenLine } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { Button } from '@/components/ui/button';
import { Tag, type TagProps } from '@/components/ui/tag';
import { TextButton } from '@/components/ui/text-button';
import { cn } from '@/lib/cn';
import {
  guestNames,
  ticketChoices,
  ticketGuest,
  ticketNumberAndAge,
  ticketRound,
  ticketTable,
} from '@/lib/orders-screen/labels';

const STAGE_TAG: Record<KitchenOrderStage, { variant: TagProps['variant']; icon: ReactNode }> = {
  new: { variant: 'danger', icon: <Bell /> },
  preparing: { variant: 'pending', icon: <ChefHat /> },
  ready: { variant: 'success', icon: <Check /> },
  served: { variant: 'neutral', icon: <CircleCheck /> },
  cancelled: { variant: 'danger', icon: <CircleX /> },
};

const ACTION_VARIANT = { accept: 'success', markReady: 'ink', served: 'secondary' } as const;

export interface OrderTicketProps {
  order: PlacedOrder;
  /** The board's clock, for "3 min". */
  nowMs: number;
  /** The step being sent for this order, if any. */
  busy: boolean;
  onStep: (order: PlacedOrder, to: PlacedOrder['status']) => void;
  onCancel: (order: PlacedOrder) => void;
  /** The whole group's names, when the board has them, so a ticket and a bill say the same. */
  names?: ReadonlyMap<string, string>;
}

/**
 * One order on the Orders screen (D1): the table, the number and how long ago, where it has got
 * to, every line with its choices and notes, the guest's note, and the one next step. A new
 * order is outlined and washes gently until someone accepts it. A round of a group also says
 * which one it is, and who each dish is for.
 */
export function OrderTicket({ order, nowMs, busy, onStep, onCancel, names }: OrderTicketProps) {
  const id = useId();
  const stage = kitchenOrderStage(order.status);
  const next = kitchenNextStep(order.status);
  const tag = STAGE_TAG[stage];
  const fresh = stage === 'new';
  const round = ticketRound(order);
  const guests = names ?? guestNames(order.group?.members ?? []);

  return (
    <article
      aria-labelledby={`${id}-table`}
      aria-describedby={`${id}-stage`}
      data-order-number={order.daily_number}
      className={cn(
        'flex w-full flex-col rounded-card bg-surface',
        fresh ? 'animate-attention ring-primary' : 'ring-line',
      )}
    >
      <header className="flex items-start gap-3 p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 id={`${id}-table`} className="font-heading text-h3 text-ink">
            {ticketTable(order)}
          </h3>
          <p className="text-small text-muted tabular-nums">{ticketNumberAndAge(order, nowMs)}</p>
          {round === null ? null : <p className="text-small text-muted tabular-nums">{round}</p>}
        </div>
        <Tag id={`${id}-stage`} variant={tag.variant} icon={tag.icon}>
          {tStaff(`ordersScreen.stage.${stage}`)}
        </Tag>
      </header>

      <div className="mx-4 flex flex-1 flex-col gap-3 border-t border-line py-4">
        <ul className="flex flex-col gap-3">
          {order.items.map((item, index) => {
            const choices = ticketChoices(item);
            const guest = ticketGuest(item, guests);
            return (
              // Lines have no id of their own, and their order never changes.
              <li key={index} className="flex gap-3">
                <span className="w-8 shrink-0 font-semibold text-ink tabular-nums">
                  {t('order.quantity', { count: item.quantity })}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  {/* A long dish name sends the guest's name to a line of its own. */}
                  <span className="flex flex-wrap justify-between gap-x-3 text-body text-ink">
                    <span>{item.name_snapshot}</span>
                    {guest === null ? null : (
                      <span className="min-w-0 font-semibold wrap-break-word">{guest}</span>
                    )}
                  </span>
                  {choices === null ? null : (
                    <span className="text-small text-muted">{choices}</span>
                  )}
                  {item.notes === null ? null : (
                    <span className="text-small font-semibold text-ink">{item.notes}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {order.notes === null ? null : (
          <p className="flex items-start gap-2 rounded-input bg-reward-soft p-3 text-small text-ink">
            <PenLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {order.notes}
          </p>
        )}
        {stage === 'cancelled' && order.cancel_reason !== null ? (
          <p className="text-small text-muted">{order.cancel_reason}</p>
        ) : null}
      </div>

      {next === null ? null : (
        <footer className="mt-auto flex flex-col items-center gap-1 px-4 pb-3">
          <Button
            variant={ACTION_VARIANT[next.action]}
            size="lg"
            fullWidth
            loading={busy}
            disabled={busy}
            aria-describedby={`${id}-table`}
            onClick={() => {
              onStep(order, next.to);
            }}
          >
            {tStaff(`ordersScreen.action.${next.action}`)}
          </Button>
          <TextButton
            size="touch"
            className="text-muted"
            disabled={busy}
            aria-describedby={`${id}-table`}
            onClick={() => {
              onCancel(order);
            }}
          >
            {tStaff('ordersScreen.cancel.open')}
          </TextButton>
        </footer>
      )}
    </article>
  );
}
