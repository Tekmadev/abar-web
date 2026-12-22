'use client';

import { ChevronDown } from 'lucide-react';
import { type ComponentPropsWithRef, useRef } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses } from './field-base';
import { usePickedBeforeHydration } from './typed-before-hydration';

export type NativeSelectProps = ComponentPropsWithRef<'select'> & {
  /** Classes for the box around the select and its chevron (its width, for one). */
  wrapperClassName?: string;
};

/**
 * A short list to pick from (a birthday's month and day): the browser's own select, so phones
 * open their own picker, drawn like the kit's text fields, with one chevron that says it opens.
 * Label it like any control: a `<label>` around it or `aria-labelledby`.
 */
export function NativeSelect({
  className,
  wrapperClassName,
  children,
  ...props
}: NativeSelectProps) {
  const boxRef = useRef<HTMLSpanElement>(null);
  usePickedBeforeHydration(boxRef);
  return (
    <span ref={boxRef} className={cn('relative flex', wrapperClassName)}>
      <select
        className={cn(controlClasses, 'appearance-none pr-11 text-ellipsis', className)}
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
