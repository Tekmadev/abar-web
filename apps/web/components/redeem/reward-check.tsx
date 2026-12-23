import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { StaffReward } from '@tekmadev/abar-shared/schemas';
import { CalendarClock, CircleCheck, Clock, Utensils } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tag } from '@/components/ui/tag';
import { guestLine, rewardWords } from '@/lib/redeem/labels';
import { formatMoney } from '@/lib/restaurants/labels';
import { rewardDate, timeLeft, whenLines } from '@/lib/welcome/labels';

export interface RewardCheckProps {
  reward: StaffReward;
  currency: string;
  timeZone: string;
  now: Date;
  busy: boolean;
  /** Redeeming did not go through: nothing was used. */
  error: string | null;
  headingRef?: Ref<HTMLHeadingElement>;
  onRedeem: () => void;
  onCancel: () => void;
}

function Rule({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-body text-ink [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-muted">
      {icon}
      <span>{children}</span>
    </li>
  );
}

/**
 * D2: a reward that can be used now. What to give, for whom, and what staff check first; then
 * one tap redeems it.
 */
export function RewardCheck({
  reward,
  currency,
  timeZone,
  now,
  busy,
  error,
  headingRef,
  onRedeem,
  onCancel,
}: RewardCheckProps) {
  const { rules, guest } = reward;
  const { what, from, more } = rewardWords(reward);
  const left = timeLeft(reward.expires_at, now);
  const expires = tStaff('redeem.verify.expires', {
    date: rewardDate(reward.expires_at, timeZone),
  });
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-5">
        <div className="flex flex-col items-start gap-3">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-display text-balance text-ink focus-visible:outline-none"
          >
            {what}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Tag variant="success" icon={<CircleCheck />}>
              {tStaff('redeem.verify.valid')}
            </Tag>
            {from === null ? null : <p className="text-body text-muted">{from}</p>}
          </div>
          {more === null ? null : <p className="text-body text-ink">{more}</p>}
        </div>
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-primary-soft font-heading text-h3 text-ink"
          >
            {guest.first_name.charAt(0)}
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="truncate font-heading text-h3 text-ink">{guest.first_name}</p>
            <p className="text-small text-muted">{guestLine(guest, timeZone, now)}</p>
          </div>
        </div>
        {rules.minSpendCents === null || rules.minSpendCents === 0 ? null : (
          <Banner
            tone="warning"
            title={tStaff('redeem.verify.minSpend', {
              amount: formatMoney(rules.minSpendCents, currency, true),
            })}
          />
        )}
        <ul className="flex flex-col gap-2.5">
          {rules.dineInOnly ? (
            <Rule icon={<Utensils aria-hidden="true" />}>{tStaff('redeem.verify.dineIn')}</Rule>
          ) : null}
          {whenLines(rules).map((line) => (
            <Rule key={line} icon={<Clock aria-hidden="true" />}>
              {line}
            </Rule>
          ))}
          <Rule icon={<CalendarClock aria-hidden="true" />}>
            {/* The days left stay together on a narrow phone. */}
            {left === null ? expires : `${expires} · ${left.replaceAll(' ', '\u00a0')}`}
          </Rule>
        </ul>
      </Card>
      {error === null ? null : <Banner tone="danger" title={error} />}
      {/* At the bottom of a phone, under the thumb; right below the card on a tablet. */}
      <div className="mt-auto flex flex-col gap-3 pt-2 sm:mt-0">
        <Button
          variant="success"
          size="lg"
          fullWidth
          loading={busy}
          disabled={busy}
          onClick={onRedeem}
        >
          {tStaff('redeem.verify.redeem')}
        </Button>
        <Button variant="secondary" size="lg" fullWidth disabled={busy} onClick={onCancel}>
          {tStaff('redeem.verify.cancel')}
        </Button>
      </div>
    </div>
  );
}
