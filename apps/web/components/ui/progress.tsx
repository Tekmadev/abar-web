import { t } from '@tekmadev/abar-shared/copy';

import { cn } from '@/lib/cn';
import { countText } from '@/lib/count';

export interface ProgressProps {
  value: number;
  max?: number;
  /** Visible label, for example "Punch card" or "Step 1 of 2". Also the accessible name. */
  label: string;
  /** Show "3 of 5" next to the label. */
  showValue?: boolean;
  /** `thin` is the 4px bar under a page header; `regular` is the 8px track. */
  size?: 'thin' | 'regular';
  hideLabel?: boolean;
  className?: string;
}

export function clampProgress(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(Math.max(value, 0), max);
}

export function Progress({
  value,
  max = 100,
  label,
  showValue = false,
  size = 'regular',
  hideLabel = false,
  className,
}: ProgressProps) {
  const safeMax = max > 0 && Number.isFinite(max) ? max : 1;
  const current = clampProgress(value, safeMax);
  const percent = (current / safeMax) * 100;
  const valueText = t('a11y.progress', { value: countText(current), max: countText(safeMax) });

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {hideLabel ? null : (
        <div className="flex items-baseline justify-between gap-3 text-small">
          <span className="font-semibold text-ink">{label}</span>
          {showValue ? <span className="text-muted">{valueText}</span> : null}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={current}
        aria-valuetext={valueText}
        className={cn(
          'w-full overflow-hidden rounded-pill bg-primary-soft',
          size === 'thin' ? 'h-1' : 'h-2',
        )}
      >
        <div
          className="h-full rounded-pill bg-primary transition-[width] duration-(--abar-duration-slow) ease-move"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
    </div>
  );
}
