import { t } from '@tekmadev/abar-shared/copy';

import { type BrandTone, LOADER, LOADER_STILL } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

const SIZE = {
  sm: 'size-12',
  md: 'size-16',
  lg: 'size-24',
} as const;

export interface BrandLoaderProps {
  /** `light` on cream or white, `dark` on tomato or ink. */
  tone?: BrandTone;
  size?: keyof typeof SIZE;
  /** What screen readers hear. Defaults to "Loading". */
  label?: string;
  className?: string;
}

/**
 * The Abar loader for full-screen and section waits: the Table sun setting itself, on a loop.
 * It announces itself as a status. With Reduce Motion on it shows the still symbol instead:
 * the `<source>` media query runs in the page, where browsers do honour the setting.
 * Inside buttons and other small controls, use Spinner.
 */
export function BrandLoader({ tone = 'light', size = 'md', label, className }: BrandLoaderProps) {
  const loader = LOADER[tone];
  const still = LOADER_STILL[tone];
  return (
    <span role="status" className={cn('inline-flex', className)}>
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet={still.src} />
        <img
          src={loader.src}
          width={loader.width}
          height={loader.height}
          alt=""
          decoding="async"
          className={SIZE[size]}
        />
      </picture>
      <span className="sr-only">{label ?? t('a11y.loading')}</span>
    </span>
  );
}
