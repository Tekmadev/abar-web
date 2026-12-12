import { clsx } from 'clsx';
import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint } from 'lucide-react';

export type Tone = 'info' | 'success' | 'warning' | 'danger';

const icons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleExclamationPoint,
  danger: CircleExclamationPoint,
} as const;

/**
 * The icon that pairs with a status color, so meaning never rests on color alone.
 * `className` adds classes (position) and is joined, not merged, so the size stays: that keeps
 * tailwind-merge off screens with a tight JavaScript budget (the lead form).
 */
export function StatusIcon({ tone, className }: { tone: Tone; className?: string }) {
  const Icon = icons[tone];
  return (
    <Icon aria-hidden="true" className={clsx('size-5 shrink-0', className)} strokeWidth={2.25} />
  );
}
