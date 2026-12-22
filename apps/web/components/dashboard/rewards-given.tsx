'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantAutomations } from '@tekmadev/abar-shared/schemas';
import type { ReactNode } from 'react';

import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { Toggle } from '@/components/ui/toggle';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { cn } from '@/lib/cn';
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
 * What guests get without points, and what they hear about it: the welcome gift, the birthday gift
 * and the reminders, a row each. A part that could not be read is left out.
 */
export function RewardsGiven({
  welcome,
  automations,
  currency,
  busy,
  onBirthday,
  onStopBirthday,
  onReminders,
}: {
  welcome: WelcomeOnPage | undefined;
  automations: RestaurantAutomations | undefined;
  currency: string;
  /** A change is on its way. */
  busy: boolean;
  onBirthday: () => void;
  onStopBirthday: () => void;
  onReminders: (on: boolean) => void;
}) {
  const live = usePageLive();
  if (welcome === undefined && automations === undefined) return null;
  const birthday = automations?.birthday_gift;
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
        {birthday === undefined ? null : (
          <GiftRow
            title={tStaff('rewardsPage.birthday.title')}
            what={birthday?.description}
            detail={
              birthday === null
                ? tStaff('rewardsPage.birthday.none')
                : birthday.min_spend_cents === null
                  ? tStaff('rewardsPage.birthday.body')
                  : tStaff('rewardsPage.birthday.bodyFrom', {
                      amount: formatMoney(birthday.min_spend_cents, currency, true),
                    })
            }
          >
            <TextButton
              size="touch"
              disabled={!live || busy}
              aria-label={tStaff(
                birthday === null
                  ? 'rewardsPage.birthday.addNamed'
                  : 'rewardsPage.birthday.changeNamed',
              )}
              onClick={onBirthday}
            >
              {tStaff(
                birthday === null ? 'rewardsPage.birthday.add' : 'rewardsPage.birthday.change',
              )}
            </TextButton>
            {birthday === null ? null : (
              <TextButton
                size="touch"
                disabled={!live || busy}
                aria-label={tStaff('rewardsPage.birthday.stopNamed')}
                onClick={onStopBirthday}
              >
                {tStaff('rewardsPage.birthday.stop')}
              </TextButton>
            )}
          </GiftRow>
        )}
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
