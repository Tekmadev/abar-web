'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { WINBACK_DAYS } from '@tekmadev/abar-shared/opening';
import type { RestaurantAutomations } from '@tekmadev/abar-shared/schemas';
import type { ReactNode } from 'react';

import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { Toggle } from '@/components/ui/toggle';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { cn } from '@/lib/cn';
import { type GivenGift, givenGift, type GivenGiftDetails } from '@/lib/dashboard/automations-flow';
import type { CardRestaurant } from '@/lib/dashboard/opening-flow';
import { formatMoney } from '@/lib/restaurants/labels';

export interface WelcomeOnPage {
  gift: CardRestaurant['gift'];
  /** Whether guests order through Abar. Where they don't, their first bill brings the gift. */
  takesOrders: boolean;
  /** Where the gift is changed. */
  href: string;
}

/**
 * What guests get without points, and what they hear about it: the welcome gift, the birthday gift,
 * the win-back gift and the reminders, a row each. A part that could not be read is left out.
 */
export function RewardsGiven({
  welcome,
  automations,
  currency,
  busy,
  onGift,
  onStopGift,
  onReminders,
}: {
  welcome: WelcomeOnPage | undefined;
  automations: RestaurantAutomations | undefined;
  currency: string;
  /** A change is on its way. */
  busy: boolean;
  /** Set this gift, or change it. */
  onGift: (kind: GivenGift) => void;
  onStopGift: (kind: GivenGift) => void;
  onReminders: (on: boolean) => void;
}) {
  const live = usePageLive();
  if (welcome === undefined && automations === undefined) return null;
  return (
    <section aria-labelledby="rewards-given" className="flex flex-col gap-3">
      <h2 id="rewards-given" className="font-heading text-h3 text-ink">
        {tStaff('rewardsPage.given.title')}
      </h2>
      <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line">
        {welcome === undefined ? null : (
          <GiftRow
            title={tStaff('rewardsPage.welcome.title')}
            what={welcome.gift?.what}
            detail={welcomeDetail(welcome, currency)}
          >
            <a href={welcome.href} className={textButtonVariants({ size: 'touch' })}>
              {tStaff(
                welcome.gift === null ? 'rewardsPage.welcome.add' : 'rewardsPage.welcome.change',
              )}
            </a>
          </GiftRow>
        )}
        {GIVEN.map((kind) => {
          const gift = givenGift(automations, kind);
          if (gift === undefined) return null;
          return (
            <GiftRow
              key={kind}
              title={tStaff(`rewardsPage.${kind}.title`)}
              what={gift?.description}
              detail={givenDetail(kind, gift, currency)}
            >
              <TextButton
                size="touch"
                disabled={!live || busy}
                aria-label={tStaff(
                  gift === null
                    ? `rewardsPage.${kind}.addNamed`
                    : `rewardsPage.${kind}.changeNamed`,
                )}
                onClick={() => {
                  onGift(kind);
                }}
              >
                {tStaff(gift === null ? `rewardsPage.${kind}.add` : `rewardsPage.${kind}.change`)}
              </TextButton>
              {gift === null ? null : (
                <TextButton
                  size="touch"
                  disabled={!live || busy}
                  aria-label={tStaff(`rewardsPage.${kind}.stopNamed`)}
                  onClick={() => {
                    onStopGift(kind);
                  }}
                >
                  {tStaff(`rewardsPage.${kind}.stop`)}
                </TextButton>
              )}
            </GiftRow>
          );
        })}
        {automations === undefined ? null : (
          <li className="py-3">
            <Toggle
              label={tStaff('rewardsPage.reminders.title')}
              description={tStaff('rewardsPage.reminders.body')}
              checked={automations.reminders}
              disabled={!live}
              onCheckedChange={onReminders}
            />
          </li>
        )}
      </ul>
    </section>
  );
}

const GIVEN = ['birthday', 'winback'] as const satisfies readonly GivenGift[];

function givenDetail(kind: GivenGift, gift: GivenGiftDetails | null, currency: string): string {
  if (gift === null) return tStaff(`rewardsPage.${kind}.none`);
  const amount =
    gift.min_spend_cents === null ? null : formatMoney(gift.min_spend_cents, currency, true);
  if (kind === 'birthday') {
    return amount === null
      ? tStaff('rewardsPage.birthday.body')
      : tStaff('rewardsPage.birthday.bodyFrom', { amount });
  }
  const days = gift.days_since_visit ?? WINBACK_DAYS.suggested;
  return amount === null
    ? tStaffPlural('rewardsPage.winback.body', days)
    : tStaffPlural('rewardsPage.winback.bodyFrom', days, { amount });
}

function welcomeDetail({ gift, takesOrders }: WelcomeOnPage, currency: string): string {
  if (gift === null) {
    return tStaff(takesOrders ? 'rewardsPage.welcome.none' : 'rewardsPage.welcome.noOrders.none');
  }
  if (gift.minSpendCents === null) {
    return tStaff(takesOrders ? 'rewardsPage.welcome.body' : 'rewardsPage.welcome.noOrders.body');
  }
  return tStaff(
    takesOrders ? 'rewardsPage.welcome.bodyFrom' : 'rewardsPage.welcome.noOrders.bodyFrom',
    { amount: formatMoney(gift.minSpendCents, currency, true) },
  );
}

/** One gift: its name, what it is (nothing when there is none), and what can be done with it. */
function GiftRow({
  title,
  what,
  detail,
  children,
}: {
  title: string;
  what: string | undefined;
  detail: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 py-3">
      <div
        className={cn(
          'flex min-w-28 flex-1 flex-col gap-0.5',
          // On a phone the words of a gift get the whole row, and the actions go under them.
          what !== undefined && 'max-sm:basis-full',
        )}
      >
        <h3 className="font-body text-body font-medium text-ink">{title}</h3>
        {what === undefined ? null : <p className="text-body wrap-anywhere text-ink">{what}</p>}
        <p className="text-small text-pretty text-muted">{detail}</p>
      </div>
      <div className="flex shrink-0 items-center gap-4">{children}</div>
    </li>
  );
}
