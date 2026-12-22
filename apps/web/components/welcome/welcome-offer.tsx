'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { ChevronRight, Gift } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { track } from '@/lib/analytics/client';

/** A restaurant's welcome offer as the menu shows it, put into words on the server. */
export interface WelcomeOfferView {
  /** What the guest gets ("A free tiramisu with your first meal."). */
  gift: string;
  /** One line per condition ("When you spend $20 or more", "Dine-in only"...). */
  rules: string[];
  /** "Use it within 14 days of claiming it." */
  validFor: string;
  /** The claim page (`/r/<slug>/welcome`). */
  claimHref: string;
  /** The diner's own welcome reward here, when they have one: the bar then opens it. */
  rewardHref: string | null;
}

/**
 * A1: the welcome gift at the top of a restaurant's menu: what it is, then its conditions in one
 * quiet line, so the first dishes are in view below it. "Claim my gift" opens the claim page;
 * "Maybe later" folds the card into a bar above the menu, which still leads to it. A diner who
 * already has the gift sees only the bar, which opens their reward.
 */
export function WelcomeOffer({
  offer,
  restaurant,
}: {
  offer: WelcomeOfferView;
  restaurant: string;
}) {
  const [folded, setFolded] = useState(false);

  if (offer.rewardHref !== null || folded) {
    const href = offer.rewardHref ?? offer.claimHref;
    return (
      <Card asChild variant="sunken" padding="none" interactive className="bg-primary-soft">
        <Link
          href={href}
          // Not loaded ahead: the claim page's and reward's scripts would count against the
          // menu's script budget, and they are one tap away (see lighthouserc.cjs).
          prefetch={false}
          onClick={() => {
            if (offer.rewardHref === null) track('welcome_claim_started', { restaurant });
          }}
          className="flex min-h-touch items-center gap-3 px-4 py-3"
        >
          <Gift aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 text-small font-semibold">
            {t('welcome.menuBar', { gift: offer.gift })}
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
        </Link>
      </Card>
    );
  }

  return (
    <Card asChild className="flex flex-col gap-4">
      <section aria-labelledby="welcome-offer-title">
        <div className="flex flex-col gap-1.5">
          <h2 id="welcome-offer-title" className="flex items-center gap-2 font-heading text-h2">
            <Gift aria-hidden="true" className="size-6 shrink-0 text-primary" />
            {t('welcome.offerTitle')}
          </h2>
          <p className="text-h3 text-pretty wrap-anywhere">{offer.gift}</p>
          <p className="text-small text-pretty text-muted">
            {[...offer.rules, offer.validFor].join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="flex-1">
            <Link
              href={offer.claimHref}
              // Not loaded ahead, as the bar's link above.
              prefetch={false}
              onClick={() => {
                track('welcome_claim_started', { restaurant });
              }}
            >
              {t('welcome.claim')}
            </Link>
          </Button>
          <Button
            variant="tertiary"
            className="flex-1"
            onClick={() => {
              setFolded(true);
            }}
          >
            {t('common.maybeLater')}
          </Button>
        </div>
      </section>
    </Card>
  );
}
