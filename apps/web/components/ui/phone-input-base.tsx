'use client';

import { formatNanp, nanpDigits, toE164 } from '@tekmadev/abar-shared/phone';
import { clsx } from 'clsx';
import { type ComponentPropsWithRef, useId, useState } from 'react';

import { describedBy, FieldBase, fieldClasses } from './field-base';
import { useTypedBeforeHydration } from './typed-before-hydration';

// PhoneInput without the copy catalogue or tailwind-merge (see field-base.tsx): the caller
// passes every string, and `className` replaces the field wrapper's classes.

export type PhoneInputBaseProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type'
> & {
  label: string;
  /** The fixed country code shown before the number ("+1"). */
  prefixText: string;
  hint?: string;
  error?: string;
  /** The word after the label of an optional field ("Optional"); no marker when unset. */
  optionalText?: string;
  /** Classes of the field wrapper, in place of `fieldClasses`. */
  className?: string;
  /** Digits only, without the +1 (controlled). */
  value?: string;
  defaultValue?: string;
  /** Called with the 10 digits typed so far and, once complete, the E.164 number. */
  onValueChange?: (digits: string, e164: string | undefined) => void;
};

/** Canadian phone number with a fixed +1 prefix, formatted as it is typed. */
export function PhoneInputBase({
  label,
  prefixText,
  hint,
  error,
  optionalText,
  className = fieldClasses,
  id,
  value,
  defaultValue = '',
  onValueChange,
  disabled,
  ...props
}: PhoneInputBaseProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const prefixId = `${inputId}-prefix`;
  const [inner, setInner] = useState(() => nanpDigits(defaultValue));
  const digits = value === undefined ? inner : nanpDigits(value);

  const change = (typed: string) => {
    const next = nanpDigits(typed);
    if (value === undefined) setInner(next);
    onValueChange?.(next, toE164(next));
  };
  useTypedBeforeHydration(inputId, change);

  return (
    <FieldBase
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      optionalText={optionalText}
      className={className}
    >
      <div
        className={clsx(
          'flex h-input w-full items-center gap-2.5 rounded-input px-4',
          'transition-shadow duration-(--abar-duration-fast) ease-move focus-within:ring-ink',
          // Either-or, not overrides: these classes are joined, never merged.
          error ? 'ring-danger' : 'ring-line-strong',
          disabled ? 'bg-sunken' : 'bg-surface',
        )}
      >
        <span id={prefixId} className="font-medium text-muted">
          {prefixText}
        </span>
        <span aria-hidden="true" className="h-5 w-px bg-line" />
        <input
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, { hint, error }, [prefixId])}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-muted disabled:cursor-not-allowed disabled:text-muted"
          value={formatNanp(digits)}
          onChange={(event) => {
            change(event.target.value);
          }}
          {...props}
        />
      </div>
    </FieldBase>
  );
}
