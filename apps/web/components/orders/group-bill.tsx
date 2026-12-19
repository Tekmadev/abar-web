'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { BoardGroup } from '@tekmadev/abar-shared/schemas';
import { Check, UsersRound } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceRow } from '@/components/ui/choice-row';
import { Tag } from '@/components/ui/tag';
import {
  groupLeftCents,
  groupRoundsAndAge,
  guestNames,
  ticketTable,
} from '@/lib/orders-screen/labels';
import { formatMoney } from '@/lib/restaurants/labels';

export interface GroupBillProps {
  group: BoardGroup;
  currency: string;
  /** The board's clock, for "42 min". */
  nowMs: number;
  /** The group is being closed. */
  busy: boolean;
  /** `cents` is the part as shown here, or null to take the tick back. */
  onPaid: (group: BoardGroup, memberId: string, cents: number | null) => void;
  onClose: (group: BoardGroup) => void;
}

/**
 * The bill of a table that orders together: each guest's part as the host split it in the app,
 * ticked by staff as it is paid, and what is left. The guests pay the restaurant on its own
 * machine; a tick is a note for the team.
 */
export function GroupBill({ group, currency, nowMs, busy, onPaid, onClose }: GroupBillProps) {
  const id = useId();
  const names = guestNames(group.members);
  const name = (memberId: string) => names.get(memberId) ?? tStaff('ordersScreen.round.unnamed');
  const money = (cents: number) => formatMoney(cents, currency);
  const { split, parts, subtotal_cents: subtotal, total_cents: typed } = group.bill;
  const owing = parts.filter((part) => part.cents > 0 || part.paid_cents > 0);
  const nothing = parts.filter((part) => part.cents === 0 && part.paid_cents === 0);
  const left = groupLeftCents(group);

  return (
    <Card asChild padding="none" className="flex w-full flex-col">
      <article aria-labelledby={`${id}-table`}>
        <header className="flex items-start gap-3 p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 id={`${id}-table`} className="font-heading text-h3 text-ink">
              {ticketTable(group)}
            </h3>
            <p className="text-small text-muted tabular-nums">{groupRoundsAndAge(group, nowMs)}</p>
          </div>
          <Tag
            variant={group.status === 'closed' ? 'neutral' : 'pending'}
            icon={group.status === 'closed' ? <Check /> : <UsersRound />}
          >
            {tStaff(`ordersScreen.groups.status.${group.status === 'closed' ? 'closed' : 'open'}`)}
          </Tag>
        </header>

        <div className="mx-4 flex flex-1 flex-col gap-2 border-t border-line py-4">
          <p className="text-small text-muted">
            {tStaff(`ordersScreen.groups.split.${split}`, { name: name(group.host) })}
          </p>
          <fieldset className="flex min-w-0 flex-col" aria-describedby={`${id}-table`}>
            <legend className="sr-only">{tStaff('ordersScreen.groups.partsLabel')}</legend>
            {owing.map((part) => {
              const paid = part.paid_cents >= part.cents;
              return (
                <ChoiceRow
                  key={part.member_id}
                  type="checkbox"
                  name={`${id}-paid`}
                  label={name(part.member_id)}
                  detail={money(part.cents)}
                  strongDetail
                  description={
                    paid || part.paid_cents === 0
                      ? undefined
                      : tStaff('ordersScreen.groups.paidSome', {
                          paid: money(part.paid_cents),
                          left: money(part.cents - part.paid_cents),
                        })
                  }
                  checked={paid}
                  onCheckedChange={(checked) => {
                    onPaid(group, part.member_id, checked ? part.cents : null);
                  }}
                />
              );
            })}
          </fieldset>
          {nothing.length === 0 ? null : (
            <p className="text-small text-pretty text-muted">
              {tStaff('ordersScreen.groups.nothing', {
                names: nothing.map((part) => name(part.member_id)).join(', '),
              })}
            </p>
          )}
        </div>

        <footer className="mt-auto flex flex-col gap-4 px-4 pb-4">
          <dl className="flex flex-col gap-2 border-t border-line pt-4 tabular-nums">
            <div className="flex items-start justify-between gap-3">
              <dt className="flex min-w-0 flex-col text-body text-ink">
                {tStaff('ordersScreen.groups.total')}
                <span className="text-small text-muted">
                  {typed === null
                    ? tStaff('ordersScreen.groups.beforeTax')
                    : tStaff('ordersScreen.groups.asTyped')}
                </span>
              </dt>
              <dd className="text-body text-ink">{money(typed ?? subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 font-semibold">
              {left === 0 ? (
                <dt className="flex items-center gap-2 text-body text-success">
                  <Check aria-hidden="true" className="size-5" />
                  {tStaff('ordersScreen.groups.allPaid')}
                </dt>
              ) : (
                <dt className="text-body text-ink">{tStaff('ordersScreen.groups.left')}</dt>
              )}
              <dd className="font-heading text-h3 text-ink">{money(left)}</dd>
            </div>
          </dl>
          <Button
            variant={left === 0 ? 'ink' : 'secondary'}
            size="lg"
            fullWidth
            loading={busy}
            disabled={busy}
            aria-describedby={`${id}-table`}
            onClick={() => {
              onClose(group);
            }}
          >
            {tStaff('ordersScreen.groups.close')}
          </Button>
        </footer>
      </article>
    </Card>
  );
}
