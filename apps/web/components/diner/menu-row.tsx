'use client';

import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import type { ItemView } from '@tekmadev/abar-shared/rules';

import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { cn } from '@/lib/cn';
import {
  dishFacts,
  dishFactsSpoken,
  type HighlightBadge,
  mediaUrl,
  priceText,
  stateText,
} from '@/lib/restaurants/labels';

import { DishFactsLine, PhotoTile } from './parts';

export interface MenuRowProps {
  view: ItemView;
  currency: string;
  /** How many of this dish, without choices, are in the order (the "+" stepper). */
  quantity: number;
  /**
   * Set when the dish can go straight into the order (no sizes or choices). Dishes with choices
   * open the sheet from their "+" instead. Leave out both when the dish cannot be added.
   */
  onChangeQuantity?: (quantity: number) => void;
  onAdd?: () => void;
  onOpen: () => void;
  divider: boolean;
  /** The Popular section hides "Popular": every dish in it is. */
  hideBadge?: HighlightBadge;
  /** In an answer of the menu chat: no description, and a smaller photo. */
  compact?: boolean;
}

/**
 * One dish on the menu: name, description, then its facts in words (`DishFactsLine`), and the
 * photo with the "+" over its corner. A dish without a photo shows the "+" alone. The text opens
 * the dish; so does the photo, for a pointer.
 */
export function MenuRow({
  view,
  currency,
  quantity,
  onChangeQuantity,
  onAdd,
  onOpen,
  divider,
  hideBadge,
  compact = false,
}: MenuRowProps) {
  const { item } = view;
  const facts = dishFacts(item, view.tags, { hideBadge });
  const price = priceText(view.price, currency);
  const state = stateText(view.state);
  const photo = mediaUrl(item.photo_path, 'card');
  const description = compact ? null : item.description;
  // Read as one line with pauses, in the order it is drawn (WCAG 2.5.3: the name comes first).
  const spoken = [item.name, description ?? '', price, ...dishFactsSpoken(facts, state)]
    .filter((part) => part !== '')
    .join(', ');
  const onChange = onChangeQuantity ?? onAdd;
  const stepper =
    onChange === undefined ? null : (
      <QuantityStepper
        itemName={item.name}
        quantity={onChangeQuantity ? quantity : 0}
        max={MAX_ITEM_QUANTITY}
        onChange={onChange}
        className={photo === null ? undefined : 'absolute -right-1.5 -bottom-1.5'}
      />
    );

  return (
    <li
      className={cn('flex gap-4', compact ? 'py-3' : 'py-4', divider && 'border-t border-line')}
      data-item-id={item.id}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={spoken}
        className="flex min-w-0 flex-1 flex-col items-start gap-1.5 rounded-card text-left focus-visible:focus-ring"
      >
        {/* The spaces between the parts are not drawn (flex), but keep the words apart in the
            text, so the visible text stays part of the spoken name (WCAG 2.5.3). */}
        <span className="font-heading text-h3 wrap-anywhere text-ink">{item.name}</span>{' '}
        {description ? (
          <span className="line-clamp-2 text-small text-muted">{description}</span>
        ) : null}{' '}
        <DishFactsLine price={price} facts={facts} state={state} className="pt-1" />
      </button>
      {photo === null ? (
        stepper === null ? null : (
          <div className="flex shrink-0 items-center">{stepper}</div>
        )
      ) : (
        <div className={cn('relative shrink-0', compact ? 'size-20' : 'size-26')}>
          {/* The same as the text's button, for a pointer only: keyboards and screen readers
              use that one. */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={onOpen}
            className="block size-full"
          >
            <PhotoTile src={photo} className="size-full" />
          </button>
          {stepper}
        </div>
      )}
    </li>
  );
}
