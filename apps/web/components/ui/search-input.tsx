'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { Search, X } from 'lucide-react';
import { type ComponentPropsWithRef, useId, useRef, useState } from 'react';

import { cn } from '@/lib/cn';

import { IconButton } from './button';
import { controlClasses, Field } from './field';
import { useTypedBeforeHydration } from './typed-before-hydration';

export type SearchInputProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'value' | 'defaultValue' | 'onChange' | 'type'
> & {
  label?: string;
  /** Show the label on screen. Search fields usually rely on the placeholder and icon. */
  showLabel?: boolean;
  className?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

export function SearchInput({
  label = t('fields.search'),
  showLabel = false,
  className,
  id,
  value,
  defaultValue = '',
  onValueChange,
  placeholder,
  ...props
}: SearchInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;

  const update = (next: string) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };
  useTypedBeforeHydration(inputId, update);

  return (
    <Field label={label} htmlFor={inputId} hideLabel={!showLabel} className={className}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder={placeholder ?? label}
          className={cn(
            controlClasses,
            'pr-12 pl-12 [&::-webkit-search-cancel-button]:appearance-none',
          )}
          value={current}
          onChange={(event) => {
            update(event.target.value);
          }}
          {...props}
        />
        {current ? (
          <IconButton
            label={t('fields.clearSearch')}
            icon={<X />}
            className="absolute top-1/2 right-0.5 -translate-y-1/2 text-muted"
            onClick={() => {
              update('');
              inputRef.current?.focus();
            }}
          />
        ) : null}
      </div>
    </Field>
  );
}
