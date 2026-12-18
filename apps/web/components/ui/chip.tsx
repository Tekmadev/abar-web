import { Check } from 'lucide-react';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cn } from '@/lib/cn';

export type ChipProps = Omit<ComponentPropsWithRef<'button'>, 'aria-pressed'> & {
  /** Toggle chips (filters, quick replies). Selected chips also show a check. */
  selected?: boolean;
  icon?: ReactNode;
  /**
   * One of a row that shares the width, such as the days of the week: it fills its cell and keeps
   * its size when selected, so no check; the dark fill tells it apart.
   */
  compact?: boolean;
};

/** 40px pill with a 48px touch target, as on the canvas (`.chip`, `.chip.on`). */
export function Chip({
  selected,
  icon,
  compact = false,
  className,
  children,
  type,
  ...props
}: ChipProps) {
  return (
    <button
      type={type ?? 'button'}
      aria-pressed={selected}
      className={cn(
        'relative inline-flex h-chip shrink-0 items-center gap-1.5 rounded-pill bg-surface px-4 text-small font-medium text-ink ring-line',
        'transition-colors duration-(--abar-duration-fast) ease-move hover:bg-sunken',
        'focus-visible:focus-ring disabled:pointer-events-none disabled:opacity-40',
        'after:absolute after:-inset-x-0 after:-inset-y-1 after:content-[""]',
        '[&_svg]:size-4',
        compact && 'w-full justify-center px-0',
        selected && 'bg-ink text-surface ring-0 hover:bg-ink',
        className,
      )}
      {...props}
    >
      {selected && !compact ? <Check aria-hidden="true" strokeWidth={3} /> : icon}
      {children}
    </button>
  );
}
