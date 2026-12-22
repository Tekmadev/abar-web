import { Check } from 'lucide-react';
import { type ChangeEvent, useId } from 'react';

import { cn } from '@/lib/cn';

export interface ChoiceRowProps {
  /** `radio` for one choice in a group (a size), `checkbox` for several (toppings). */
  type: 'radio' | 'checkbox';
  /** The group's name: radios with the same name move with the arrow keys. */
  name: string;
  label: string;
  /** Shown at the end of the row, such as the price ("+ $2"). */
  detail?: string;
  /**
   * The detail is what people look for, such as what someone owes: in ink, at the label's size,
   * and quieter once ticked.
   */
  strongDetail?: boolean;
  /** Shown under the label, such as why the choice is not available. */
  description?: string;
  checked: boolean;
  /** Not available: it cannot be picked, and fades. */
  disabled?: boolean;
  /**
   * It cannot be picked for a moment, while the page starts or a choice is saved. It keeps its
   * full color, like a loading button, so it does not look unavailable.
   */
  waiting?: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** A line above the row, between choices of one group. */
  divider?: boolean;
  className?: string;
}

/**
 * One choice of a dish (a size, a topping) as a native radio or checkbox, so groups work with
 * the keyboard and screen readers like any form. The whole row is the 48px target.
 */
export function ChoiceRow({
  type,
  name,
  label,
  detail,
  strongDetail = false,
  description,
  checked,
  disabled = false,
  waiting = false,
  onCheckedChange,
  divider = false,
  className,
}: ChoiceRowProps) {
  const id = useId();
  const descriptionId = description ? `${id}-description` : undefined;
  // Named by its label and price only; why it is unavailable is its description.
  const labelledBy = [`${id}-label`, detail ? `${id}-detail` : undefined]
    .filter((part) => part !== undefined)
    .join(' ');
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-h-touch items-center gap-3 py-2',
        divider && 'border-t border-line',
        disabled ? 'opacity-40' : !waiting && 'cursor-pointer',
        className,
      )}
    >
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        disabled={disabled || waiting}
        aria-labelledby={labelledBy}
        aria-describedby={descriptionId}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onCheckedChange(event.target.checked);
        }}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          'flex size-6 shrink-0 items-center justify-center bg-surface text-surface ring-control',
          'transition-colors duration-(--abar-duration-fast) ease-move',
          'peer-checked:bg-ink peer-checked:ring-0 peer-focus-visible:focus-ring',
          '[&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100',
          type === 'radio' ? 'rounded-pill' : 'rounded-checkbox',
        )}
      >
        {type === 'radio' ? (
          <svg viewBox="0 0 10 10" className="size-2.5 fill-current">
            <circle cx="5" cy="5" r="5" />
          </svg>
        ) : (
          <Check className="size-4" strokeWidth={3} />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-body text-ink">
          {label}
        </span>
        {description ? (
          <span id={descriptionId} className="text-small text-muted">
            {description}
          </span>
        ) : null}
      </span>
      {detail ? (
        <span
          id={`${id}-detail`}
          className={cn(
            'shrink-0',
            strongDetail
              ? 'text-body font-semibold text-ink tabular-nums peer-checked:text-muted'
              : 'text-small text-muted',
          )}
        >
          {detail}
        </span>
      ) : null}
    </label>
  );
}
