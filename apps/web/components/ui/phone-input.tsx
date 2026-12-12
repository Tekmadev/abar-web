'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { formatNanp, nanpDigits, toE164 } from '@tekmadev/abar-shared/phone';
import { type ComponentPropsWithRef, useId, useState } from 'react';

import { cn } from '@/lib/cn';

import { describedBy, Field } from './field';

export type PhoneInputProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type'
> & {
  label?: string;
  hint?: string;
  error?: string;
  className?: string;
  /** Digits only, without the +1 (controlled). */
  value?: string;
  defaultValue?: string;
  /** Called with the 10 digits typed so far and, once complete, the E.164 number. */
  onValueChange?: (digits: string, e164: string | undefined) => void;
};

/** Canadian mobile number with a fixed +1 prefix, formatted as it is typed. */
export function PhoneInput({
  label = t('fields.mobileNumber'),
  hint,
  error,
  className,
  id,
  value,
  defaultValue = '',
  onValueChange,
  disabled,
  ...props
}: PhoneInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const prefixId = `${inputId}-prefix`;
  const [inner, setInner] = useState(() => nanpDigits(defaultValue));
  const digits = value === undefined ? inner : nanpDigits(value);

  return (
    <Field label={label} htmlFor={inputId} hint={hint} error={error} className={className}>
      <div
        className={cn(
          'flex h-input w-full items-center gap-2.5 rounded-input bg-surface px-4 ring-line-strong',
          'transition-shadow duration-(--abar-duration-fast) ease-move focus-within:ring-ink',
          error && 'ring-danger',
          disabled && 'bg-sunken',
        )}
      >
        <span id={prefixId} className="font-medium text-muted">
          {t('fields.countryCodeCanada')}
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
            const next = nanpDigits(event.target.value);
            if (value === undefined) setInner(next);
            onValueChange?.(next, toE164(next));
          }}
          {...props}
        />
      </div>
    </Field>
  );
}
