'use client';

import { type ComponentPropsWithRef, useId } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses, describedBy, Field } from './field';

export type TextInputProps = Omit<ComponentPropsWithRef<'input'>, 'children'> & {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  /** Classes for the outer field wrapper. */
  className?: string;
  inputClassName?: string;
};

export function TextInput({
  label,
  hint,
  error,
  optional,
  className,
  inputClassName,
  id,
  type,
  required,
  ...props
}: TextInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <Field
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      optional={optional}
      className={className}
    >
      <input
        id={inputId}
        type={type ?? 'text'}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, { hint, error })}
        className={cn(controlClasses, inputClassName)}
        {...props}
      />
    </Field>
  );
}
