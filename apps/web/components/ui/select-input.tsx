import { type ReactNode, useId } from 'react';

import { describedBy, FieldBase, fieldClasses } from './field-base';
import { NativeSelect, type NativeSelectProps } from './native-select';

export type SelectInputProps = Omit<NativeSelectProps, 'className' | 'wrapperClassName'> & {
  label: string;
  hint?: string;
  error?: string;
  /** Classes of the field wrapper, in place of the defaults. */
  className?: string;
  /** The `<option>`s. */
  children: ReactNode;
};

/** A field to pick one thing from a list, with its label, hint and error: a province, say. */
export function SelectInput({
  label,
  hint,
  error,
  className = fieldClasses,
  id,
  children,
  ...props
}: SelectInputProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <FieldBase label={label} htmlFor={selectId} hint={hint} error={error} className={className}>
      <NativeSelect
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(selectId, { hint, error })}
        {...props}
      >
        {children}
      </NativeSelect>
    </FieldBase>
  );
}
