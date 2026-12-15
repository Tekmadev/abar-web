'use client';

import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import type { ItemView } from '@tekmadev/abar-shared/rules';

import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Tag } from '@/components/ui/tag';
import { cn } from '@/lib/cn';
import {
  highlightText,
  mediaUrl,
  priceText,
  spiceText,
  stateText,
  tagLabel,
} from '@/lib/restaurants/labels';

import { DishTags, PhotoTile } from './parts';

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
}

/**
 * One dish on the menu, as in the app (canvas B6): name, description, price and tags, then the
 * photo with the "+" over its corner. The text opens the dish; so does the photo, for a pointer.
 */
export function MenuRow({
  view,
  currency,
  quantity,
  onChangeQuantity,
  onAdd,
  onOpen,
  divider,
}: MenuRowProps) {
  const { item } = view;
  const highlight = highlightText(item);
  const price = priceText(view.price, currency);
  const state = stateText(view.state);
  const spice = spiceText(item);
  // Read as one line with pauses, as the app reads it.
  const spoken = [
    highlight,
    item.name,
    item.description,
    price,
    state,
    ...view.tags.map((tag) => tagLabel(tag).label),
    spice,
  ]
    .filter((part) => part !== undefined && part !== null && part !== '')
    .join(', ');
  const onChange = onChangeQuantity ?? onAdd;

  return (
    <li className={cn('flex gap-4 py-4', divider && 'border-t border-line')} data-item-id={item.id}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={spoken}
        className="flex min-w-0 flex-1 flex-col items-start gap-1.5 rounded-card text-left focus-visible:focus-ring"
      >
        {/* The spaces between the parts are not drawn (flex), but keep the words apart in the
            text, so the visible text stays part of the spoken name (WCAG 2.5.3). */}
        {highlight === undefined ? null : <Tag variant="deal">{highlight}</Tag>}{' '}
        <span className="font-heading text-h3 text-ink">{item.name}</span>{' '}
        {item.description ? (
          <span className="line-clamp-2 text-small text-muted">{item.description}</span>
        ) : null}{' '}
        <span className="flex flex-wrap items-center gap-1.5 pt-1">
          {price === '' ? null : <span className="mr-0.5 font-semibold text-ink">{price}</span>}{' '}
          <DishTags state={state} tags={view.tags} spice={spice} className="contents" />
        </span>
      </button>
      <div className="relative size-26 shrink-0">
        {/* The same as the text's button, for a pointer only: keyboards and screen readers
            use that one. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={onOpen}
          className="block size-full"
        >
          <PhotoTile src={mediaUrl(item.photo_path, 'card')} className="size-full" />
        </button>
        {onChange === undefined ? null : (
          <QuantityStepper
            itemName={item.name}
            quantity={onChangeQuantity ? quantity : 0}
            max={MAX_ITEM_QUANTITY}
            onChange={onChange}
            className="absolute -right-1.5 -bottom-1.5"
          />
        )}
      </div>
    </li>
  );
}
