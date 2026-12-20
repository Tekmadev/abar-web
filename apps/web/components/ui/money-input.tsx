'use client';

import { type ComponentPropsWithRef, useId } from 'react';

import { cn } from '@/lib/cn';
import { cleanMoney, currencySymbol } from '@/lib/money';

import { controlClasses, describedBy, Field } from './field';

export type MoneyInputProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode' | 'size'
> & {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  /** The restaurant's currency ("CAD"), shown as its symbol in front of the amount. */
  currency: string;
  /** `lg`: for a screen that is all about the amount. */
  size?: 'md' | 'lg';
  /** The amount as typed; `moneyCents()` reads it. */
  value: string;
  onValueChange: (value: string) => void;
};

/** An amount of money: a number pad on phones and tablets, and only what an amount can hold. */
export function MoneyInput({
  label,
  hint,
  error,
  className,
  currency,
  size = 'md',
  value,
  onValueChange,
  id,
  ...props
}: MoneyInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const symbol = currencySymbol(currency);
  const lg = size === 'lg';
  return (
    <Field label={label} htmlFor={inputId} hint={hint} error={error} className={className}>
      <div className={cn('relative flex items-center', lg && 'font-heading text-h1')}>
        <span aria-hidden="true" className="pointer-events-none absolute start-4 text-muted">
          {symbol}
        </span>
        <input
          autoComplete="off"
          {...props}
          id={inputId}
          type="text"
          inputMode="decimal"
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={describedBy(inputId, { hint, error })}
          className={cn(
            controlClasses,
            'tabular-nums',
            symbol.length > 1 ? 'ps-16' : lg ? 'ps-10' : 'ps-8',
            lg && 'h-16 text-h1',
          )}
          value={value}
          onChange={(event) => {
            onValueChange(cleanMoney(event.target.value));
          }}
        />
      </div>
    </Field>
  );
}
