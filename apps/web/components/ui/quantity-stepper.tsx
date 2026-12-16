'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { Minus, Plus, Trash2 } from 'lucide-react';

import { cn } from '@/lib/cn';

export interface QuantityStepperProps {
  /** The dish, for the spoken names ("Add Margherita", "Remove Margherita"). */
  itemName: string;
  quantity: number;
  onChange: (quantity: number) => void;
  /**
   * 0 on menu rows: at 0 the stepper is one "+" button, and at 1 the minus removes the dish.
   * 1 in the dish sheet, where the dish is not in the order yet.
   */
  min?: 0 | 1;
  max: number;
  /**
   * `add` (default): the green "+" of a menu row, which invites a tap. `quiet`: next to a
   * button that already does the adding (the dish sheet), so only one control is loud.
   */
  tone?: 'add' | 'quiet';
  /** What a screen reader hears when the count changes. Default: "2 in your order". */
  countLabel?: (count: number) => string;
  disabled?: boolean;
  className?: string;
}

const round =
  'inline-flex size-touch shrink-0 items-center justify-center rounded-pill transition-[background-color,transform,opacity] duration-(--abar-duration-fast) ease-move focus-visible:focus-ring active:scale-95 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-5';

/**
 * The green "+" of a menu row and the − 1 + pill it becomes (`.add` on the canvas), or the
 * quiet − 1 + of the dish sheet.
 */
export function QuantityStepper({
  itemName,
  quantity,
  onChange,
  min = 0,
  max,
  tone = 'add',
  countLabel = (count) => t('quantity.count', { count }),
  disabled = false,
  className,
}: QuantityStepperProps) {
  const look =
    tone === 'add'
      ? 'bg-success text-on-success shadow-float'
      : 'bg-surface text-ink ring-line-strong';
  if (quantity === 0) {
    return (
      <button
        type="button"
        aria-label={t('quantity.addItem', { item: itemName })}
        title={t('quantity.addItem', { item: itemName })}
        disabled={disabled}
        onClick={() => {
          onChange(1);
        }}
        className={cn(round, look, className)}
      >
        <Plus aria-hidden="true" strokeWidth={3} />
      </button>
    );
  }

  const removes = min === 0 && quantity === 1;
  const atMin = quantity <= min;
  const atMax = quantity >= max;
  return (
    <div
      role="group"
      aria-label={itemName}
      className={cn(
        'inline-flex h-touch shrink-0 items-center rounded-pill',
        look,
        disabled && 'opacity-40',
        className,
      )}
    >
      <button
        type="button"
        aria-label={removes ? t('quantity.remove', { item: itemName }) : t('quantity.decrease')}
        title={removes ? t('quantity.remove', { item: itemName }) : t('quantity.decrease')}
        disabled={disabled || atMin}
        onClick={() => {
          onChange(quantity - 1);
        }}
        className={round}
      >
        {removes ? <Trash2 aria-hidden="true" /> : <Minus aria-hidden="true" strokeWidth={3} />}
      </button>
      <span className="min-w-6 text-center text-body font-semibold tabular-nums" aria-hidden="true">
        {quantity}
      </span>
      <span className="sr-only" aria-live="polite">
        {countLabel(quantity)}
      </span>
      <button
        type="button"
        aria-label={t('quantity.increase')}
        title={t('quantity.increase')}
        disabled={disabled || atMax}
        onClick={() => {
          onChange(quantity + 1);
        }}
        className={round}
      >
        <Plus aria-hidden="true" strokeWidth={3} />
      </button>
    </div>
  );
}
