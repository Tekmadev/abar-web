'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { type ComponentPropsWithRef, useId } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses, describedBy, FieldBase, fieldClasses } from './field-base';

export type TextAreaProps = Omit<ComponentPropsWithRef<'textarea'>, 'children'> & {
  label: string;
  hint?: string;
  error?: string;
  /** Marks the label "(Optional)". */
  optional?: boolean;
  /** Classes for the outer field wrapper, merged with the defaults. */
  className?: string;
  /** Classes for the text area, merged with the defaults. */
  inputClassName?: string;
};

/**
 * A field for a few lines of text, such as notes for the kitchen: the single-line control's look,
 * three lines tall, growing by hand only downwards.
 */
export function TextArea({
  label,
  hint,
  error,
  optional,
  className,
  inputClassName,
  id,
  rows = 3,
  ...props
}: TextAreaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldBase
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      optionalText={optional ? t('common.optional') : undefined}
      className={cn(fieldClasses, className)}
    >
      <textarea
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, { hint, error })}
        className={cn(controlClasses, 'h-auto min-h-input resize-y py-3', inputClassName)}
        {...props}
      />
    </FieldBase>
  );
}
