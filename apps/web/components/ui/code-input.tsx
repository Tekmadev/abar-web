'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { type ComponentPropsWithRef, useId, useState } from 'react';

import { cn } from '@/lib/cn';

import { describedBy, Field } from './field';

export type CodeInputProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type' | 'maxLength'
> & {
  label?: string;
  /**
   * Under the boxes. Default: "Enter the 6-digit code we sent you." `null` for none, when the
   * screen already says where the code went.
   */
  hint?: string | null;
  error?: string;
  className?: string;
  /** Number of digits. SMS codes are 6. */
  length?: number;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called once all digits are entered (typed, pasted or filled by the phone's SMS autofill). */
  onComplete?: (value: string) => void;
};

/**
 * One-time code entry. A single real input sits over the digit boxes, so SMS autofill
 * (`autocomplete="one-time-code"`), paste and screen readers all work as for one field.
 */
export function CodeInput({
  label = t('fields.code'),
  hint,
  error,
  className,
  id,
  length = 6,
  value,
  defaultValue = '',
  onValueChange,
  onComplete,
  disabled,
  onFocus,
  onBlur,
  ...props
}: CodeInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [inner, setInner] = useState(() => defaultValue.replace(/\D/g, '').slice(0, length));
  const [focused, setFocused] = useState(false);
  const code = (value ?? inner).replace(/\D/g, '').slice(0, length);
  const activeIndex = Math.min(code.length, length - 1);
  const hintText = hint === null ? undefined : (hint ?? t('fields.codeHint', { count: length }));

  return (
    <Field label={label} htmlFor={inputId} hint={hintText} error={error} className={className}>
      <div className="relative flex w-fit gap-2">
        {Array.from({ length }, (_, index) => {
          const digit = code[index];
          const isActive = focused && index === activeIndex;
          return (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                'flex h-14 w-12 items-center justify-center rounded-input bg-surface font-heading text-h1 text-ink ring-line-strong',
                'transition-shadow duration-(--abar-duration-fast) ease-move',
                isActive && 'ring-ink',
                error && 'ring-danger',
                disabled && 'bg-sunken text-muted',
              )}
            >
              {digit ?? ''}
            </span>
          );
        })}
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          // No maxLength: it would cut a pasted "482 913" before the spaces are removed.
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, { hint: hintText, error })}
          className="absolute inset-0 h-full w-full bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent disabled:cursor-not-allowed"
          value={code}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, length);
            if (value === undefined) setInner(next);
            onValueChange?.(next);
            if (next.length === length && code.length !== length) onComplete?.(next);
          }}
          {...props}
        />
      </div>
    </Field>
  );
}
