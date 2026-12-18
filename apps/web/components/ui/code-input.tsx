'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { type ComponentPropsWithRef, useId, useState } from 'react';

import { cn } from '@/lib/cn';

import { describedBy, Field } from './field';

/** What a code is made of, and how the field reads what is typed or pasted. */
export interface CodeKind {
  /** Keeps the characters a code can hold, in the form it is stored in. */
  clean: (typed: string) => string;
  inputMode: 'numeric' | 'text';
  autoComplete: string;
  autoCapitalize?: 'characters';
  pattern?: string;
  /** Letters and digits together read best in the code face. */
  mono?: boolean;
}

/** A texted sign-in code: digits, filled in by the phone when it can. */
const DIGITS: CodeKind = {
  clean: (typed) => typed.replace(/\D/g, ''),
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  pattern: '[0-9]*',
};

export type CodeInputProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type' | 'maxLength' | 'size'
> & {
  label?: string;
  /**
   * Under the boxes. Default: "Enter the 6-digit code we sent you." `null` for none, when the
   * screen already says where the code went.
   */
  hint?: string | null;
  error?: string;
  className?: string;
  /** Number of characters. SMS codes and reward codes are 6. */
  length?: number;
  /** What the code is made of. Default: digits, as in a texted code. */
  kind?: CodeKind;
  /** `lg`: taller boxes that share the width, for a screen that is all about the code. */
  size?: 'md' | 'lg';
  /** A wider gap after every so many boxes, as a long code is written ("K7M4-XP2H"). */
  groupEvery?: number;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called once all characters are in (typed, pasted or filled by the phone's SMS autofill). */
  onComplete?: (value: string) => void;
  /** Something typed cannot be in this code, so it was left out. */
  onRejected?: () => void;
};

/**
 * Code entry in boxes. A single real input sits over them, so SMS autofill
 * (`autocomplete="one-time-code"`), paste and screen readers all work as for one field.
 */
export function CodeInput({
  label = t('fields.code'),
  hint,
  error,
  className,
  id,
  length = 6,
  kind = DIGITS,
  size = 'md',
  groupEvery,
  value,
  defaultValue = '',
  onValueChange,
  onComplete,
  onRejected,
  disabled,
  onFocus,
  onBlur,
  ...props
}: CodeInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [inner, setInner] = useState(() => kind.clean(defaultValue).slice(0, length));
  const [focused, setFocused] = useState(false);
  const code = kind.clean(value ?? inner).slice(0, length);
  const activeIndex = Math.min(code.length, length - 1);
  const hintText = hint === null ? undefined : (hint ?? t('fields.codeHint', { count: length }));

  return (
    <Field label={label} htmlFor={inputId} hint={hintText} error={error} className={className}>
      <div
        className={cn(
          'relative flex',
          // Eight boxes still fit a narrow phone.
          length > 6 ? 'gap-1.5' : 'gap-2',
          size === 'lg' ? 'w-full' : 'w-fit',
        )}
      >
        {Array.from({ length }, (_, index) => {
          const digit = code[index];
          const isActive = focused && index === activeIndex;
          return (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                'flex items-center justify-center rounded-input bg-surface text-ink ring-line-strong',
                size === 'lg' ? 'h-16 min-w-0 flex-1' : 'h-14 w-12',
                kind.mono ? 'font-mono text-code-large tracking-normal' : 'font-heading text-h1',
                'transition-shadow duration-(--abar-duration-fast) ease-move',
                groupEvery !== undefined && index > 0 && index % groupEvery === 0 && 'ml-2',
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
          inputMode={kind.inputMode}
          autoComplete={kind.autoComplete}
          autoCapitalize={kind.autoCapitalize}
          pattern={kind.pattern}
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
            const typed = event.target.value;
            const cleaned = kind.clean(typed);
            // Typing on after a full code was refused starts the next one.
            const startsOver = Boolean(error) && code.length === length && cleaned.length > length;
            const next = (startsOver ? cleaned.slice(length) : cleaned).slice(0, length);
            if (value === undefined) setInner(next);
            onValueChange?.(next);
            if (cleaned.length < typed.replace(/[\s-]/g, '').length) onRejected?.();
            if (next.length === length && next !== code) onComplete?.(next);
          }}
          {...props}
        />
      </div>
    </Field>
  );
}
