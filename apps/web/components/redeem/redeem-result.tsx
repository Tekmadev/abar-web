import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { startsLater } from '@tekmadev/abar-shared/rules';
import type { BillReceipt, RewardRefusal, StaffReward } from '@tekmadev/abar-shared/schemas';
import { Check, X } from 'lucide-react';
import type { Ref } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { clockTime, redeemedWhen, rewardWords } from '@/lib/redeem/labels';
import { formatMoney } from '@/lib/restaurants/labels';
import { rewardDate, whenLines } from '@/lib/welcome/labels';

const headingClasses = 'font-heading text-display text-balance focus-visible:outline-none';

/** D3: the reward is redeemed. Green to the edges, so it reads from across the counter. */
export function RedeemDone({
  reward,
  by,
  timeZone,
  headingRef,
  onNext,
}: {
  reward: StaffReward;
  by: string;
  timeZone: string;
  headingRef?: Ref<HTMLHeadingElement>;
  onNext: () => void;
}) {
  const name = reward.guest.first_name;
  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center gap-8 bg-success px-screen py-10 text-center text-on-success"
    >
      <div className="my-auto flex max-w-lg flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="mb-3 flex size-28 animate-pop-in items-center justify-center rounded-pill bg-on-success text-success"
        >
          <Check className="size-16" strokeWidth={3} />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className={headingClasses}>
          {tStaff('redeem.done.title')}
        </h1>
        <p className="font-heading text-h2 text-balance">{rewardWords(reward).what}</p>
        <p className="text-h3">{tStaff('redeem.done.forGuest', { name })}</p>
        {reward.redeemed_at === null ? null : (
          <p className="text-body tabular-nums">
            {tStaff('redeem.done.byAt', {
              time: clockTime(reward.redeemed_at, timeZone),
              name: by,
            })}
          </p>
        )}
      </div>
      <Button variant="secondary" size="lg" fullWidth className="max-w-md" onClick={onNext}>
        {tStaff('redeem.done.next')}
      </Button>
    </main>
  );
}

/**
 * The points for a bill are given: the same green, with the number to say to the guest. "Undo" is
 * there for a wrong amount, as long as the database allows it.
 */
export function PointsGiven({
  bill,
  busy,
  error,
  headingRef,
  onNext,
  onUndo,
}: {
  bill: BillReceipt;
  busy: boolean;
  /** "Undo" did not go through, and why. */
  error: string | null;
  headingRef?: Ref<HTMLHeadingElement>;
  onNext: () => void;
  onUndo: () => void;
}) {
  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center gap-8 bg-success px-screen py-10 text-center text-on-success"
    >
      <div className="my-auto flex max-w-lg flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="mb-3 flex size-28 animate-pop-in items-center justify-center rounded-pill bg-on-success text-success"
        >
          <Check className="size-16" strokeWidth={3} />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className={`${headingClasses} tabular-nums`}>
          {tStaffPlural('redeem.points.done.title', bill.points)}
        </h1>
        {bill.guest_first_name === null ? null : (
          <p className="font-heading text-h2">
            {tStaff('redeem.points.done.forGuest', { name: bill.guest_first_name })}
          </p>
        )}
        <p className="text-h3 tabular-nums">
          {tStaffPlural('redeem.points.done.balance', bill.points_balance)}
        </p>
        <p className="text-body tabular-nums">
          {tStaff('redeem.points.done.bill', {
            amount: formatMoney(bill.amount_cents, bill.currency),
          })}
        </p>
      </div>
      <div className="flex w-full max-w-md flex-col gap-3">
        {error === null ? null : <Banner tone="danger" title={error} className="text-start" />}
        <Button variant="secondary" size="lg" fullWidth disabled={busy} onClick={onNext}>
          {tStaff('redeem.done.next')}
        </Button>
        <button
          type="button"
          disabled={busy}
          onClick={onUndo}
          className="min-h-touch rounded-pill text-body font-semibold underline underline-offset-4 focus-visible:focus-ring disabled:opacity-40"
        >
          {tStaff('redeem.points.done.undo')}
        </button>
      </div>
    </main>
  );
}

/** Why a known reward cannot be used, with what staff can tell the guest. */
export function refusalLines(
  reason: RewardRefusal,
  reward: StaffReward,
  timeZone: string,
  now: Date,
): string[] {
  switch (reason) {
    case 'expired':
      return [
        tStaff('redeem.refused.expired.body', { date: rewardDate(reward.expires_at, timeZone) }),
      ];
    case 'already_redeemed': {
      if (reward.redeemed_at === null) return [];
      const when = redeemedWhen(reward.redeemed_at, timeZone, now);
      return [
        reward.redeemed_by === null
          ? tStaff('redeem.refused.already_redeemed.body', { when })
          : tStaff('redeem.refused.already_redeemed.bodyBy', { when, name: reward.redeemed_by }),
      ];
    }
    case 'void':
      return [tStaff('redeem.refused.void.body')];
    case 'not_valid_now':
      if (startsLater(reward, now) && reward.starts_at !== null) {
        const date = rewardDate(reward.starts_at, timeZone);
        return [tStaff('redeem.refused.not_valid_now.nextVisit', { date })];
      }
      return [tStaff('redeem.refused.not_valid_now.body'), ...whenLines(reward.rules)];
  }
}

/** D3: the reward cannot be used, and why, in plain words. Nothing was used up. */
export function RedeemRefused({
  reason,
  reward,
  timeZone,
  now,
  headingRef,
  onNext,
}: {
  reason: RewardRefusal;
  reward: StaffReward;
  timeZone: string;
  now: Date;
  headingRef?: Ref<HTMLHeadingElement>;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center gap-8 py-4 text-center">
      <div className="my-auto flex flex-col items-center gap-3 sm:my-0">
        <span
          aria-hidden="true"
          className="mb-3 flex size-28 animate-pop-in items-center justify-center rounded-pill bg-danger-soft text-danger"
        >
          <X className="size-16" strokeWidth={3} />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className={`${headingClasses} text-ink`}>
          {tStaff(`redeem.refused.${reason}.title`)}
        </h1>
        <div className="flex flex-col gap-1 text-body text-pretty text-ink">
          {refusalLines(reason, reward, timeZone, now).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <p className="text-body text-pretty text-muted">
          {rewardWords(reward).what}{' '}
          {tStaff('redeem.done.forGuest', { name: reward.guest.first_name })}
        </p>
      </div>
      <Button variant="ink" size="lg" fullWidth onClick={onNext}>
        {tStaff('redeem.refused.another')}
      </Button>
    </div>
  );
}
