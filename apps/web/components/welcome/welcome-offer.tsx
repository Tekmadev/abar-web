import { ChevronRight, Gift } from 'lucide-react';
import Link from 'next/link';

import { Card } from '@/components/ui/card';

/** A restaurant's welcome gift as the menu shows it, put into words on the server. */
export type WelcomeOfferView =
  /** The gift that comes with a first order (or a first bill, where no orders are taken). */
  | { kind: 'offer'; title: string; gift: string; about: string[] }
  /** The guest has it: the way to it. */
  | { kind: 'held'; text: string; href: string };

/**
 * A1: the welcome gift at the top of a restaurant's menu: that a first order comes with it, what it
 * is, and its conditions in one quiet line (`about`), so the first dishes are in view below it. There is
 * nothing to press: ordering is the next step, and the order's page gives the gift. A guest who has
 * the gift sees a bar that opens it.
 */
export function WelcomeOffer({ offer }: { offer: WelcomeOfferView }) {
  if (offer.kind === 'held') {
    return (
      <Card asChild variant="sunken" padding="none" interactive className="bg-primary-soft">
        <Link
          href={offer.href}
          // Not loaded ahead: the reward's scripts would count against the menu's script budget,
          // and it is one tap away (see lighthouserc.cjs).
          prefetch={false}
          className="flex min-h-touch items-center gap-3 px-4 py-3"
        >
          <Gift aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 text-small font-semibold">{offer.text}</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
        </Link>
      </Card>
    );
  }

  return (
    <Card asChild className="flex flex-col gap-1.5">
      <section aria-labelledby="welcome-offer-title">
        <h2 id="welcome-offer-title" className="flex items-start gap-2 font-heading text-h2">
          <Gift aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
          <span className="text-balance">{offer.title}</span>
        </h2>
        <p className="text-h3 text-pretty wrap-anywhere">{offer.gift}</p>
        {offer.about.map((line) => (
          <p key={line} className="text-small text-pretty text-muted">
            {line}
          </p>
        ))}
      </section>
    </Card>
  );
}
