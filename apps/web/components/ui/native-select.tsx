'use client';

import { ChevronDown } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses } from './field-base';
import { usePageLive } from './typed-before-hydration';

export type NativeSelectProps = ComponentPropsWithRef<'select'> & {
  /** Classes for the box around the select and its chevron (its width, for one). */
  wrapperClassName?: string;
};

/**
 * A short list to pick from (a birthday's month and day): the browser's own select, so phones
 * open their own picker, drawn like the kit's text fields, with one chevron that says it opens.
 * Label it like any control: a `<label>` around it or `aria-labelledby`. It opens once the page is
 * live: React would put the option it had rendered back, and an earlier pick would be lost.
 */
export function NativeSelect({
  className,
  wrapperClassName,
  disabled = false,
  children,
  ...props
}: NativeSelectProps) {
  const live = usePageLive();
  return (
    <span className={cn('relative flex', wrapperClassName)}>
      <select
        className={cn(controlClasses, 'appearance-none pr-11 text-ellipsis', className)}
        disabled={!live || disabled}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted"
      />
    </span>
  );
}
