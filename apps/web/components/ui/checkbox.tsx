'use client';

import { Check, Minus } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';

import { cn } from '@/lib/cn';

export type CheckboxProps = Omit<
  ComponentPropsWithRef<typeof CheckboxPrimitive.Root>,
  'children'
> & {
  label: ReactNode;
  description?: ReactNode;
  /** Card style used for consent rows on the canvas: the whole card is the target. */
  card?: boolean;
};

export function Checkbox({
  label,
  description,
  card = false,
  className,
  id,
  disabled,
  ...props
}: CheckboxProps) {
  const autoId = useId();
  const boxId = id ?? autoId;
  const descriptionId = description ? `${boxId}-description` : undefined;

  return (
    <div
      className={cn(
        'flex min-h-touch items-start gap-3',
        card && 'rounded-card bg-surface p-3.5 ring-line',
        disabled && 'opacity-40',
        className,
      )}
    >
      <CheckboxPrimitive.Root
        id={boxId}
        disabled={disabled}
        aria-describedby={descriptionId}
        className={cn(
          'peer mt-px flex size-6 shrink-0 items-center justify-center rounded-checkbox bg-surface text-surface ring-line-strong',
          'transition-colors duration-(--abar-duration-fast) ease-move',
          'data-[state=checked]:bg-ink data-[state=checked]:ring-0 data-[state=indeterminate]:bg-ink',
          'focus-visible:focus-ring disabled:cursor-not-allowed',
          // 24px box, 48px target.
          'relative after:absolute after:-inset-3 after:content-[""]',
        )}
        {...props}
      >
        <CheckboxPrimitive.Indicator className="flex items-center justify-center">
          {props.checked === 'indeterminate' ? (
            <Minus aria-hidden="true" className="size-4" strokeWidth={3} />
          ) : (
            <Check aria-hidden="true" className="size-4" strokeWidth={3} />
          )}
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <div className="flex min-w-0 flex-col gap-0.5 pt-px">
        <label htmlFor={boxId} className={cn('text-small text-ink', !disabled && 'cursor-pointer')}>
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-small text-muted">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
