import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import type { OrderPerks, RestaurantProfile } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import { PointsProgress } from '@/components/diner/order-perks';
import { ThemeScope } from '@/components/theme/theme-scope';
import { iconButtonVariants } from '@/components/ui/button';
import { orderPath } from '@/lib/orders/paths';
import { giftConditions, pointsTitle, signUpWords } from '@/lib/orders/perks';
import { mediaUrl } from '@/lib/restaurants/labels';
import { rewardNames } from '@/lib/welcome/labels';
import { signUpBoxes } from '@/lib/welcome/text';

import { GiftTicket } from './gift-ticket';
import { WelcomeClaim, type WelcomeClaimProps } from './welcome-claim';

export interface ClaimScreenProps extends Pick<
  WelcomeClaimProps,
  'start' | 'googleHref' | 'googleFailed'
> {
  profile: Pick<
    RestaurantProfile,
    'slug' | 'name' | 'logo_path' | 'currency' | 'theme' | 'page_theme' | 'welcome_offer'
  >;
  orderId: string;
  perks: OrderPerks;
}

/**
 * A2, the whole page: signing up for what an order gives, in the restaurant's colors. The gift is
 * drawn as the ticket it becomes (`GiftTicket`), with the points under it, then the steps.
 * `/r/<slug>/order/<id>/claim` shows it, and so does `/dev/claim` for the speed checks.
 */
export function ClaimScreen({ profile, orderId, perks, start, ...google }: ClaimScreenProps) {
  const { gift, points } = perks;
  const offered = gift?.state === 'offered' ? gift : null;
  return (
    <ThemeScope
      theme={profile.theme?.colors ?? defaultTheme}
      page={profile.page_theme}
      className="min-h-dvh bg-bg"
    >
      <header className="bg-header-bg text-on-header">
        <div className="mx-auto flex w-full max-w-phone items-center gap-2 py-2 pr-screen pl-2">
          <Link
            href={orderPath(profile.slug, orderId)}
            prefetch={false}
            aria-label={t('common.back')}
            className={iconButtonVariants({ variant: 'ghost' })}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <p className="min-w-0 flex-1 font-heading text-h3">{profile.name}</p>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto flex w-full max-w-phone flex-col gap-6 px-screen pt-6 pb-12"
      >
        {offered === null ? null : (
          <GiftTicket
            label={tOrderPerks('gift.badge')}
            restaurantName={profile.name}
            logo={mediaUrl(profile.logo_path, 'logo')}
            title={rewardNames({ ...offered, points_spent: null }).what}
            titleAs="h1"
            stub={
              <ul className="flex flex-col gap-1 text-small text-muted">
                {(profile.welcome_offer === null
                  ? [tOrderPerks('gift.nextVisit')]
                  : giftConditions(profile.welcome_offer, profile.currency)
                ).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            }
          />
        )}
        {points === null ? null : (
          <div className="flex flex-col gap-3">
            {offered === null ? (
              <h1 className="font-heading text-h1 text-balance">{pointsTitle(points)}</h1>
            ) : (
              <p className="text-body font-semibold text-ink">{pointsTitle(points)}</p>
            )}
            <PointsProgress points={points} />
          </div>
        )}
        <WelcomeClaim
          order={{ restaurantSlug: profile.slug, orderId }}
          start={start}
          {...google}
          {...signUpBoxes(profile.name)}
          words={signUpWords(perks, start)}
        />
      </main>
    </ThemeScope>
  );
}
