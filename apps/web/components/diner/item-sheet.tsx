'use client';

import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import {
  canPick,
  checkSelection,
  groupIssue,
  initialSelection,
  isSingleChoice,
  type ItemSelection,
  type ItemView,
  selectVariant,
  setQuantity,
  toCartLine,
  toggleOption,
} from '@tekmadev/abar-shared/rules';
import type { CartLineInput, MenuItem } from '@tekmadev/abar-shared/schemas';
import { CircleAlert } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ChoiceRow } from '@/components/ui/choice-row';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Sheet } from '@/components/ui/sheet';
import { Tag } from '@/components/ui/tag';
import {
  estimateCents,
  formatMoney,
  groupHint,
  hasAllergenInfo,
  highlightText,
  issueText,
  mediaUrl,
  optionPrice,
  priceText,
  spiceText,
  stateText,
} from '@/lib/restaurants/labels';

import { AllergenNotice, DishTags, PhotoTile } from './parts';

export interface ItemSheetProps {
  /** The dish to show; null closes the sheet. */
  view: ItemView | null;
  currency: string;
  /** False when the restaurant takes no orders through Abar (paused, or loyalty only). */
  canOrder: boolean;
  /** Shown when the restaurant is paused. */
  pausedNotice: string | null;
  onClose: () => void;
  onAdd: (item: MenuItem, line: CartLineInput) => void;
}

/** A5: a dish with its photo, tags, sizes and choices, and "Add to order · $X". */
export function ItemSheet({
  view,
  currency,
  canOrder,
  pausedNotice,
  onClose,
  onAdd,
}: ItemSheetProps) {
  // The last dish stays drawn while the sheet slides away.
  const [shown, setShown] = useState<ItemView | null>(view);
  if (view !== null && view !== shown) setShown(view);
  // The picks start over each time a dish opens.
  const [picks, setPicks] = useState<Picks | null>(null);
  const open = view !== null;
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPicks(null);
  }
  const current = view ?? shown;
  const state: Picks | null =
    current === null
      ? null
      : picks?.itemId === current.item.id
        ? picks
        : { itemId: current.item.id, selection: initialSelection(current.item), showIssues: false };
  const update = (next: Partial<Omit<Picks, 'itemId'>>) => {
    if (state !== null) setPicks({ ...state, ...next });
  };

  return (
    <Sheet
      open={view !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={current?.item.name ?? ''}
      footer={
        current !== null && state !== null && canOrder && current.state === 'available' ? (
          <AddBar
            item={current.item}
            currency={currency}
            selection={state.selection}
            onChange={(selection) => {
              update({ selection });
            }}
            onAdd={(line) => {
              onAdd(current.item, line);
            }}
            onShowIssues={() => {
              update({ showIssues: true });
            }}
          />
        ) : undefined
      }
    >
      {current === null || state === null ? null : (
        <ItemDetails
          view={current}
          currency={currency}
          pausedNotice={pausedNotice}
          selection={state.selection}
          showIssues={state.showIssues}
          onChange={(selection) => {
            update({ selection });
          }}
        />
      )}
    </Sheet>
  );
}

interface Picks {
  readonly itemId: string;
  readonly selection: ItemSelection;
  /** Set once the diner tries to add with a required choice missing. */
  readonly showIssues: boolean;
}

function ItemDetails({
  view,
  currency,
  pausedNotice,
  selection,
  showIssues,
  onChange,
}: {
  view: ItemView;
  currency: string;
  pausedNotice: string | null;
  selection: ItemSelection;
  showIssues: boolean;
  onChange: (selection: ItemSelection) => void;
}) {
  const { item } = view;
  const check = checkSelection(item, selection);
  const highlight = highlightText(item);
  const calories = item.extras.calories;
  const price = priceText(view.price, currency);
  const ordering = view.state === 'available';
  const idPrefix = useId();

  return (
    <div className="flex flex-col gap-6">
      <PhotoTile src={mediaUrl(item.photo_path, 'sheet')} className="aspect-4/3 w-full" />
      <div className="flex flex-col items-start gap-2">
        {highlight === undefined ? null : <Tag variant="deal">{highlight}</Tag>}
        {item.description ? <p className="text-body text-muted">{item.description}</p> : null}
        <p className="flex flex-wrap items-baseline gap-x-3">
          {price === '' ? null : <span className="font-semibold text-ink">{price}</span>}
          {calories === undefined ? null : (
            <span className="text-small text-muted">
              {t('app.item.calories', { count: calories })}
            </span>
          )}
        </p>
        <DishTags state={stateText(view.state)} tags={view.tags} spice={spiceText(item)} />
        {/* Allergen and diet information always comes with "Confirm with your server". */}
        {hasAllergenInfo(view.tags) ? <AllergenNotice className="mt-1" /> : null}
        {pausedNotice === null ? null : <Banner tone="warning" title={pausedNotice} />}
      </div>

      {item.variants.length > 0 ? (
        <Group title={t('app.item.variantsTitle')} required>
          {item.variants.map((variant, index) => (
            <ChoiceRow
              key={variant.id}
              type="radio"
              name={`${idPrefix}-variant`}
              label={variant.name}
              detail={formatMoney(variant.price_cents, currency)}
              checked={selection.variantId === variant.id}
              disabled={!ordering}
              onCheckedChange={() => {
                onChange(selectVariant(selection, variant.id));
              }}
              divider={index > 0}
            />
          ))}
        </Group>
      ) : null}

      {item.modifier_groups.map((group) => {
        const issue = showIssues && !check.ok ? groupIssue(check.issues, group.id) : undefined;
        // A radio cannot be unticked, so only a required single choice is drawn as radios; an
        // optional one ("Swap your pasta") is a checkbox the diner can untick.
        const radio = isSingleChoice(group) && group.min_select >= 1;
        return (
          <Group
            key={group.id}
            title={group.name}
            required={group.min_select > 0}
            hint={groupHint(group)}
            issue={issue === undefined ? undefined : issueText(issue)}
          >
            {group.options.map((option, index) => {
              const picked = selection.optionIds.includes(option.id);
              return (
                <ChoiceRow
                  key={option.id}
                  type={radio ? 'radio' : 'checkbox'}
                  name={`${idPrefix}-${group.id}`}
                  label={option.name}
                  detail={optionPrice(option.price_delta_cents, currency)}
                  description={option.is_available ? undefined : t('app.item.optionUnavailable')}
                  checked={picked}
                  disabled={!ordering || (!picked && !canPick(group, selection, option.id))}
                  onCheckedChange={() => {
                    onChange(toggleOption(group, selection, option.id));
                  }}
                  divider={index > 0}
                />
              );
            })}
          </Group>
        );
      })}
    </div>
  );
}

function Group({
  title,
  required,
  hint,
  issue,
  children,
}: {
  title: string;
  required: boolean;
  hint?: string;
  issue?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="contents">
        <span className="flex items-start justify-between gap-3">
          <span className="flex flex-col gap-0.5">
            <span className="font-heading text-h3 text-ink">{title}</span>
            {hint === undefined ? null : <span className="text-small text-muted">{hint}</span>}
          </span>
          <Tag variant={required ? 'primary' : 'neutral'}>
            {required ? t('app.item.required') : t('common.optional')}
          </Tag>
        </span>
      </legend>
      {issue === undefined ? null : (
        <p role="alert" className="flex items-center gap-1.5 text-small font-semibold text-danger">
          <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
          {issue}
        </p>
      )}
      <div className="flex flex-col">{children}</div>
    </fieldset>
  );
}

function AddBar({
  item,
  currency,
  selection,
  onChange,
  onAdd,
  onShowIssues,
}: {
  item: MenuItem;
  currency: string;
  selection: ItemSelection;
  onChange: (selection: ItemSelection) => void;
  onAdd: (line: CartLineInput) => void;
  onShowIssues: () => void;
}) {
  const check = checkSelection(item, selection);
  const total = check.ok ? check.totalCents : estimateCents(item, selection);
  return (
    <div className="flex items-center gap-3">
      <QuantityStepper
        itemName={item.name}
        quantity={selection.quantity}
        min={1}
        max={MAX_ITEM_QUANTITY}
        countLabel={(count) => tPlural('cart.itemCount', count)}
        onChange={(quantity) => {
          onChange(setQuantity(selection, quantity));
        }}
      />
      <Button
        size="lg"
        className="min-w-0 flex-1"
        onClick={() => {
          if (check.ok) onAdd(toCartLine(item, selection));
          else onShowIssues();
        }}
      >
        {t('app.item.addToOrder', { price: formatMoney(total, currency) })}
      </Button>
    </div>
  );
}
