import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

import { controlClasses } from './field-base';

/**
 * A time of day, in the browser's own field, so phones open their own picker. Two fit side by
 * side on a phone without the clock, which a tap does not need. Label it like any control.
 */
export function TimeInput({ className, ...props }: Omit<ComponentPropsWithRef<'input'>, 'type'>) {
  return (
    <input
      type="time"
      className={cn(
        controlClasses,
        'px-3 tabular-nums max-sm:[&::-webkit-calendar-picker-indicator]:hidden',
        className,
      )}
      {...props}
    />
  );
}
