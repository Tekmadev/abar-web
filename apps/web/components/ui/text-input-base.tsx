'use client';

import { type ComponentPropsWithRef, useId } from 'react';

import { controlClasses, describedBy, FieldBase, fieldClasses } from './field-base';

// TextInput without the copy catalogue or tailwind-merge (see field-base.tsx): the caller
// passes every string, and class names replace the defaults instead of merging with them.

export type TextInputBaseProps = Omit<ComponentPropsWithRef<'input'>, 'children'> & {
  label: string;
  hint?: string;
  error?: string;
  /** The word after the label of an optional field ("Optional"); no marker when unset. */
  optionalText?: string;
  /** Classes of the field wrapper, in place of `fieldClasses`. */
  className?: string;
  /** Classes of the input, in place of `controlClasses`. */
  inputClassName?: string;
};

export function TextInputBase({
  label,
  hint,
  error,
  optionalText,
  className = fieldClasses,
  inputClassName = controlClasses,
  id,
  type,
  ...props
}: TextInputBaseProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldBase
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      optionalText={optionalText}
      className={className}
    >
      <input
        id={inputId}
        type={type ?? 'text'}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, { hint, error })}
        className={inputClassName}
        {...props}
      />
    </FieldBase>
  );
}
