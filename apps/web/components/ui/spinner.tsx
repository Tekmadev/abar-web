import { LoaderCircle } from 'lucide-react';

import { cn } from '@/lib/cn';

/** Decorative spinner. Announce loading with text or aria-busy on the surrounding control. */
export function Spinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      aria-hidden="true"
      className={cn('size-5 shrink-0 animate-spin', className)}
      strokeWidth={2.5}
    />
  );
}
