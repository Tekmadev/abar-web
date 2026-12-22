import { t } from '@tekmadev/abar-shared/copy';

import { type BrandTone, LOADER, SYMBOL } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

import { BrandAnimation } from './brand-animation';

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
 * The Abar loader for a wait inside a page: the seats round the table stir one after another,
 * and yours stays pulled out for you, on a loop. It announces itself as a status. With Reduce
 * Motion on it shows the still symbol. For a whole page on its way use LoadingScreen, and inside
 * buttons and other small controls Spinner.
 */
export function BrandLoader({ tone = 'light', size = 'md', label, className }: BrandLoaderProps) {
  return (
    <span role="status" className={cn('inline-flex', className)}>
      <BrandAnimation moving={LOADER[tone]} still={SYMBOL[tone]} className={SIZE[size]} />
      <span className="sr-only">{label ?? t('a11y.loading')}</span>
    </span>
  );
}
