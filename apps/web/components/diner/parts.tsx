'use client';

import { t } from '@tekmadev/abar-shared/copy';
import type { DinerTag } from '@tekmadev/abar-shared/rules';
import { Clock, Info, Utensils } from 'lucide-react';
import { Fragment, useState } from 'react';

import { Tag } from '@/components/ui/tag';
import { cn } from '@/lib/cn';
import { tagLabel } from '@/lib/restaurants/labels';

/**
 * Small pieces of a restaurant's page shared by the menu rows and the dish sheet.
 */

/** The line every allergen or diet answer ends with, as in the app. It cannot be hidden. */
export function AllergenNotice({ className }: { className?: string }) {
  return (
    <p className={cn('flex items-start gap-2 text-caption text-muted', className)}>
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="flex flex-col gap-0.5">
        <span>{t('safety.allergenDisclaimer')}</span>
        <strong className="font-semibold text-ink">{t('safety.confirmWithServer')}</strong>
      </span>
    </p>
  );
}

/** The no-photo tile: same size as a photo, so every row lines up. */
export function PhotoTile({ src, className }: { src: string | null; className?: string }) {
  // A photo that does not load shows the tile, never a broken image.
  const [failed, setFailed] = useState<string | null>(null);
  const shown = src !== null && failed !== src ? src : null;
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

export interface DishTagsProps {
  /** Why the dish cannot be added right now ("Sold out"), if it cannot. */
  state: string | null;
  tags: readonly DinerTag[];
  spice: string | undefined;
  className?: string;
}

/** A dish's state, its allergen and diet tags (only owner-confirmed ones) and its spice. */
export function DishTags({ state, tags, spice, className }: DishTagsProps) {
  if (state === null && tags.length === 0 && spice === undefined) return null;
  return (
    // A space after each tag keeps their words apart in the text; flex does not draw it.
    <span className={cn('flex flex-wrap gap-1.5', className)}>
      {state === null ? null : <Tag icon={<Clock />}>{state}</Tag>}{' '}
      {tags.map((tag) => {
        const { label, variant } = tagLabel(tag);
        return (
          <Fragment key={label}>
            <Tag variant={variant}>{label}</Tag>{' '}
          </Fragment>
        );
      })}
      {spice === undefined ? null : <Tag>{spice}</Tag>}
    </span>
  );
}
