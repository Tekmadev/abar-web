import { clsx } from 'clsx';
import { LoaderCircle } from 'lucide-react';

/**
 * Decorative spinner. Announce loading with text or aria-busy on the surrounding control.
 * `className` adds classes (position, color) and is joined, not merged, so the size stays:
 * that keeps tailwind-merge off screens with a tight JavaScript budget (the lead form).
 */
export function Spinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      aria-hidden="true"
      className={clsx('size-5 shrink-0 animate-spin', className)}
      strokeWidth={2.5}
    />
  );
}
