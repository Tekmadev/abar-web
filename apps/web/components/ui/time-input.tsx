'use client';

import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses } from './field-base';
import { usePageLive } from './typed-before-hydration';

/**
 * A time of day, in the browser's own field, so phones open their own picker. Two fit side by
 * side on a phone without the clock, which a tap does not need. Label it like any control. It
 * takes nothing until the page is live: a time picked before would be lost.
 */
export function TimeInput({ className, ...props }: Omit<ComponentPropsWithRef<'input'>, 'type'>) {
  const live = usePageLive();
  return (
    <input
      type="time"
      readOnly={!live}
      className={cn(
        controlClasses,
        'px-3 tabular-nums max-sm:[&::-webkit-calendar-picker-indicator]:hidden',
        className,
      )}
      {...props}
    />
  );
}
