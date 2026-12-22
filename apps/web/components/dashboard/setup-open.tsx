'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type {
  ManagedRestaurant,
  RestaurantOpening,
  RestaurantSetup,
} from '@tekmadev/abar-shared/schemas';
import { Check, Circle, CircleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { textButtonVariants } from '@/components/ui/text-button';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import { openRestaurantAction } from '@/lib/dashboard/opening-actions';
import {
  cardContent,
  type CardRestaurant,
  openingAnswer,
  type OpeningPart,
  openingParts,
  type OpeningProblem,
  openingProblem,
  printedCodes,
} from '@/lib/dashboard/opening-flow';
import { stepsLeft } from '@/lib/dashboard/setup-flow';

import { SetupFrame } from './setup-frame';
import { TableCard } from './table-card';

/**
 * Step 5 (C1): the last look before guests can come in. What they need has to be there; the gift
 * and the codes can wait. The database decides once more, and the page then says it is open.
 */
export function SetupOpen({
  restaurant,
  setup,
  opening,
  card,
  logo,
  hrefs,
}: {
  restaurant: ManagedRestaurant;
  setup: RestaurantSetup;
  opening: RestaurantOpening;
  card: CardRestaurant;
  logo: string | null;
  hrefs: Record<OpeningPart['key'] | 'exit', string>;
}) {
  const live = usePageLive();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<OpeningProblem | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const firstId = useId();

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (failed !== null) failedRef.current?.focus();
  }, [failed]);

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    const result = await openingAnswer(openRestaurantAction(restaurant.id));
    if (!result.ok) {
      setBusy(false);
      setFailed(result.error);
      return;
    }
    // Still busy: the page that says it is open takes this one's place.
    track('restaurant_opened', {
      restaurant: restaurant.slug,
      gift: opening.gift !== null,
      tables: opening.tables.length,
      counter: opening.counter !== null,
    });
  };

  const ready = opening.needs.length === 0;
  return (
    <SetupFrame
      wide
      step="open"
      later={stepsLeft(setup, opening)}
      title={tStaff('setup.open.title', { restaurant: setup.name })}
      intro={[
        ready ? tStaff('setup.open.ready') : '',
        tStaff(opening.takes_orders ? 'setup.open.body' : 'setup.open.bodyNoOrders'),
      ]
        .join(' ')
        .trim()}
      titleRef={titleRef}
      exit={
        <Button asChild variant="secondary" size="sm">
          <a href={hrefs.exit}>{tStaff('setup.exit')}</a>
        </Button>
      }
    >
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10">
        <div className="flex flex-col gap-5">
          {failed === null ? null : (
            <div ref={failedRef} tabIndex={-1} className="focus-visible:outline-none">
              <Banner tone="danger" title={openingProblem(failed)} />
            </div>
          )}
          <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line sm:px-5">
            {openingParts(opening, setup).map((part) => (
              <PartRow key={part.key} part={part} href={hrefs[part.key]} />
            ))}
          </ul>
          {restaurant.role === 'owner' ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button
                loading={busy}
                disabled={!live || busy || !ready}
                aria-describedby={ready ? undefined : firstId}
                onClick={() => void open()}
              >
                {tStaff('setup.open.open')}
              </Button>
              {ready ? null : (
                <p id={firstId} className="text-body text-muted">
                  {tStaff('setup.open.first')}
                </p>
              )}
            </div>
          ) : (
            <p className="text-body text-ink">{tStaff('setup.open.ownerOnly')}</p>
          )}
        </div>
        <div className="flex flex-col items-center gap-3">
          <p className="text-small font-semibold text-ink">{tStaff('setup.gift.preview')}</p>
          <TableCard
            content={cardContent(card, printedCodes(opening)[0] ?? null)}
            logo={logo}
            className="w-56 lg:w-72"
          />
        </div>
      </div>
    </SetupFrame>
  );
}

const ICONS = { done: Check, missing: CircleAlert, optional: Circle } as const;
const ICON_COLORS = {
  done: 'text-success',
  missing: 'text-danger',
  optional: 'text-muted',
} as const;

function PartRow({ part, href }: { part: OpeningPart; href: string }) {
  const name = tStaff(`setup.open.parts.${part.key}`);
  const Icon = ICONS[part.state];
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon
        aria-hidden="true"
        strokeWidth={part.state === 'done' ? 3 : 2}
        className={cn('size-5 shrink-0 self-start', ICON_COLORS[part.state], 'mt-0.5')}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-body font-semibold text-ink">{name}</span>
          <span
            className={cn(
              'text-small',
              part.state === 'done' && 'sr-only',
              part.state === 'missing' ? 'font-semibold text-danger' : 'text-muted',
            )}
          >
            {tStaff(`setup.open.${part.state}`)}
          </span>
        </p>
        <p className="text-small text-pretty wrap-anywhere text-muted">{part.detail}</p>
      </div>
      <a
        href={href}
        aria-label={tStaff(`setup.open.${part.action}Named`, { part: name })}
        className={cn(textButtonVariants({ size: 'touch' }), 'shrink-0')}
      >
        {tStaff(`setup.open.${part.action}`)}
      </a>
    </li>
  );
}
