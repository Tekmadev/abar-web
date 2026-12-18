'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { Clock, Info, Utensils } from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';

import { TextButton } from '@/components/ui/text-button';
import { cn } from '@/lib/cn';
import type { DishFacts } from '@/lib/restaurants/labels';

/**
 * Small pieces of a restaurant's page shared by the menu rows and the dish sheet.
 */

/**
 * The line every allergen or diet answer ends with, as in the app. It cannot be hidden.
 * `onConfirm`: "Confirm with your server" opens what to show them (the menu chat).
 */
export function AllergenNotice({
  className,
  onConfirm,
}: {
  className?: string;
  onConfirm?: () => void;
}) {
  return (
    <p className={cn('flex items-start gap-2 text-caption text-muted', className)}>
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="flex flex-col gap-0.5">
        <span>{t('safety.allergenDisclaimer')}</span>
        {onConfirm === undefined ? (
          <strong className="font-semibold text-ink">{t('safety.confirmWithServer')}</strong>
        ) : (
          <TextButton size="touch" onClick={onConfirm}>
            {t('safety.confirmWithServer')}
          </TextButton>
        )}
      </span>
    </p>
  );
}

/**
 * A dish's photo. A dish without one shows none (Impeccable pass, change C); a photo that
 * fails to load shows a plain tile of the same size, so the row does not jump.
 */
export function PhotoTile({ src, className }: { src: string; className?: string }) {
  // A photo that does not load shows the tile, never a broken image.
  const [failed, setFailed] = useState<string | null>(null);
  const shown = failed !== src ? src : null;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-card bg-primary-soft text-ink',
        className,
      )}
    >
      {shown === null ? (
        <Utensils aria-hidden="true" className="size-8" />
      ) : (
        // onError is the photo failing to load, not something the diner does.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <img
          src={shown}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => {
            setFailed(shown);
          }}
          className="size-full object-cover"
        />
      )}
    </span>
  );
}

/**
 * A dot between two facts on one line. Spaces keep the words apart in the text; the first one does
 * not break, so a line that wraps ends with the dot instead of starting with it.
 */
function Dot() {
  return (
    <span aria-hidden="true" className="text-muted">
      {'\u00a0· '}
    </span>
  );
}

export interface DishFactsLineProps {
  /** "$16" or "From $16", or empty when the kitchen set no price. */
  price: string;
  facts: DishFacts;
  /** Why the dish cannot be added right now ("Sold out"), if it cannot. */
  state: string | null;
  /** More plain facts for the line, after the rest ("640 cal"). */
  extra?: string;
  className?: string;
}

/**
 * A dish's facts as words, not tags (Impeccable pass, change B): the price, its badge, the
 * owner's claims and its spice on one line; what it contains on a quiet line below; and any
 * "Ask staff" on its own, with an icon, so an unconfirmed dish is never missed. The words carry
 * the meaning; the colours and icons only repeat it.
 */
export function DishFactsLine({ price, facts, state, extra, className }: DishFactsLineProps) {
  const parts: ReactNode[] = [
    price === '' ? null : (
      <span key="price" className="font-semibold text-ink tabular-nums">
        {price}
      </span>
    ),
    facts.badge === undefined ? null : (
      <span key="badge" className="font-semibold text-ink">
        {facts.badge.label}
      </span>
    ),
    ...facts.claims.map((claim) => (
      <span key={`claim-${claim}`} className="font-semibold whitespace-nowrap text-success">
        {claim}
      </span>
    )),
    facts.spice === undefined ? null : (
      <span key="spice" className="text-muted">
        {facts.spice}
      </span>
    ),
    ...facts.notes.map((note) => (
      <span key={`note-${note}`} className="text-muted">
        {note}
      </span>
    )),
    extra === undefined ? null : (
      <span key="extra" className="text-muted">
        {extra}
      </span>
    ),
  ].filter((part) => part !== null);

  return (
    <span className={cn('flex flex-col items-start gap-1', className)}>
      {parts.length === 0 ? null : (
        <span className="text-small">
          {parts.map((part, index) => (
            <Fragment key={index}>
              {index > 0 ? <Dot /> : null}
              {part}
            </Fragment>
          ))}
        </span>
      )}{' '}
      {state === null ? null : (
        <span className="inline-flex items-center gap-1 text-small font-semibold text-ink">
          <Clock aria-hidden="true" className="size-4" />
          {state}
        </span>
      )}{' '}
      {facts.warnings.length === 0 ? null : (
        <span className="text-caption text-muted">
          {facts.warnings.map((warning, index) => (
            <Fragment key={warning}>
              {index > 0 ? <Dot /> : null}
              {warning}
            </Fragment>
          ))}
        </span>
      )}{' '}
      {facts.ask.map((line) => (
        <Fragment key={line}>
          <span className="inline-flex items-center gap-1 text-caption font-semibold text-ink">
            <Info aria-hidden="true" className="size-3.5 shrink-0" />
            {line}
          </span>{' '}
        </Fragment>
      ))}
    </span>
  );
}
