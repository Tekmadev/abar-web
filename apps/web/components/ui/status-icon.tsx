import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint } from 'lucide-react';

import { cn } from '@/lib/cn';

export type Tone = 'info' | 'success' | 'warning' | 'danger';

const icons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleExclamationPoint,
  danger: CircleExclamationPoint,
} as const;

/** The icon that pairs with a status color, so meaning never rests on color alone. */
export function StatusIcon({ tone, className }: { tone: Tone; className?: string }) {
  const Icon = icons[tone];
  return (
    <Icon aria-hidden="true" className={cn('size-5 shrink-0', className)} strokeWidth={2.25} />
  );
}
