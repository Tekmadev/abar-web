'use client';

import { MAX_BILL_CENTS } from '@tekmadev/abar-shared/constants';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { pointsForSpend } from '@tekmadev/abar-shared/rules';
import type { FindGuestResult, RecentBill } from '@tekmadev/abar-shared/schemas';
import { useEffect, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceRow } from '@/components/ui/choice-row';
import { MoneyInput } from '@/components/ui/money-input';
import { moneyCents } from '@/lib/money';
import { clockTime, guestLine } from '@/lib/redeem/labels';
import { formatMoney } from '@/lib/restaurants/labels';

/** A guest found by their account code. */
export type FoundGuest = Omit<Extract<FindGuestResult, { ok: true }>, 'ok'>;

/** Whose dishes a bill is for: the guest's own, or everyone's in their group. */
type Covers = 'own' | 'table';

export interface GuestBillProps {
  found: FoundGuest;
  currency: string;
  centsPerPoint: number;
  timeZone: string;
  now: Date;
  busy: boolean;
  /** The points were not given, and why. */
  error: string | null;
  /**
   * `again`: staff saw the bill this visit already has, and mean another one. `forTable`: the bill
   * is for everyone in the guest's group.
   */
  onGive: (amountCents: number, options: { again: boolean; forTable: boolean }) => void;
  onCancel: () => void;
  /** Whether it takes the keyboard when it opens; the gallery shows two, which do not. */
  takesFocus?: boolean;
}

/** Who gave points on this visit already, and when. */
function recentLine({ staff_name, at }: RecentBill, timeZone: string): string {
  const time = clockTime(at, timeZone);
  return staff_name === null
    ? tStaff('redeem.points.recent.bodyNoName', { time })
    : tStaff('redeem.points.recent.body', { name: staff_name, time });
}

/**
 * The guest whose account code was scanned, and their bill. The button says the points before they
 * are given, so a mistyped amount shows. When this visit has a bill already, staff say first that
 * this is another one. For a guest who ordered in a group, they say whether the bill is for that
 * guest or the whole table, since what comes off it depends on that.
 */
export function GuestBill({
  found,
  currency,
  centsPerPoint,
  timeZone,
  now,
  busy,
  error,
  onGive,
  onCancel,
  takesFocus = true,
}: GuestBillProps) {
  const { guest, recent_bill: recent } = found;
  const [bill, setBill] = useState('');
  const [another, setAnother] = useState(false);
  const [chosen, setChosen] = useState<Covers | null>(null);
  const tableCents = found.table_order_cents ?? 0;
  const asksWho = tableCents > found.order_cents;
  const covers = asksWho ? chosen : 'own';
  const orderCents = covers === 'table' ? tableCents : found.order_cents;
  const cents = moneyCents(bill);
  const tooMuch = cents !== null && cents > MAX_BILL_CENTS;
  // What the button says; the database decides (`add_bill()`).
  const points =
    cents === null || tooMuch || covers === null
      ? 0
      : pointsForSpend(cents - orderCents, { centsPerPoint });
  const asksFirst = recent !== null && !another;

  // Straight to the amount, unless staff have something to read or answer first.
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const billRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (takesFocus) (asksFirst || asksWho ? headingRef : billRef).current?.focus();
  }, [asksFirst, asksWho, takesFocus]);

  return (
    <form
      noValidate
      aria-labelledby={headingId}
      className="flex flex-1 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && cents !== null && points > 0) {
          onGive(cents, { again: another, forTable: covers === 'table' });
        }
      }}
    >
      <Card padding="lg" className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-14 shrink-0 items-center justify-center rounded-pill bg-primary-soft font-heading text-h2 text-ink"
          >
            {guest.first_name.charAt(0)}
          </span>
          <div className="flex min-w-0 flex-col">
            <h1
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="truncate font-heading text-h1 text-ink focus-visible:outline-none"
            >
              {guest.first_name}
            </h1>
            <p className="text-small text-muted">{guestLine(guest, timeZone, now)}</p>
            <p className="text-small text-muted tabular-nums">
              {tStaffPlural('redeem.points.balance', guest.points_balance)}
            </p>
          </div>
        </div>
        {asksFirst ? (
          <Banner
            tone="warning"
            title={tStaff('redeem.points.recent.title', {
              amount: formatMoney(recent.amount_cents, currency),
            })}
          >
            {recentLine(recent, timeZone)}
          </Banner>
        ) : (
          <div className="flex flex-col gap-3">
            {asksWho ? (
              <fieldset className="flex min-w-0 flex-col">
                <legend className="mb-1 text-small font-semibold text-ink">
                  {tStaff('redeem.points.covers.label')}
                </legend>
                {(['own', 'table'] as const).map((value) => (
                  <ChoiceRow
                    key={value}
                    type="radio"
                    name={`${headingId}-covers`}
                    label={tStaff(`redeem.points.covers.${value}`, { name: guest.first_name })}
                    checked={chosen === value}
                    divider={value === 'table'}
                    disabled={busy}
                    onCheckedChange={() => {
                      setChosen(value);
                    }}
                  />
                ))}
              </fieldset>
            ) : null}
            <MoneyInput
              ref={billRef}
              label={tStaff('redeem.points.bill')}
              size="lg"
              currency={currency}
              error={
                tooMuch
                  ? tStaff('redeem.points.errors.invalid_amount', {
                      max: formatMoney(MAX_BILL_CENTS, currency, true),
                    })
                  : undefined
              }
              enterKeyHint="done"
              value={bill}
              onValueChange={setBill}
            />
            {covers === null || orderCents === 0 ? null : (
              <p className="text-body text-pretty text-ink">
                {tStaff('redeem.points.ordered', { amount: formatMoney(orderCents, currency) })}
              </p>
            )}
          </div>
        )}
      </Card>
      {error === null ? null : <Banner tone="danger" title={error} />}
      <div className="mt-auto flex flex-col gap-3 pt-2 sm:mt-0">
        {asksFirst ? (
          <Button
            variant="ink"
            size="lg"
            fullWidth
            onClick={() => {
              setAnother(true);
            }}
          >
            {tStaff('redeem.points.recent.again')}
          </Button>
        ) : (
          <Button
            type="submit"
            variant="success"
            size="lg"
            fullWidth
            loading={busy}
            disabled={busy || points === 0}
          >
            {points === 0
              ? tStaff('redeem.points.giveNone')
              : tStaffPlural('redeem.points.give', points)}
          </Button>
        )}
        <Button variant="secondary" size="lg" fullWidth disabled={busy} onClick={onCancel}>
          {tStaff('redeem.points.cancel')}
        </Button>
      </div>
    </form>
  );
}
