import { t } from '@tekmadev/abar-shared/copy';

import { type BrandTone, LOGO } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

const HEIGHT = {
  sm: 'h-8',
  md: 'h-10',
  lg: 'h-12',
} as const;

export interface AbarLogoProps {
  /** `light` (colour version) on cream or white, `dark` (reversed) on tomato or ink. */
  tone?: BrandTone;
  /** Shown height. Every size clears the brand guide's minimum width of 96 px. */
  size?: keyof typeof HEIGHT;
  /** Fetch it first: for a logo at the top of the first screen. */
  priority?: boolean;
  className?: string;
}

/**
 * The Abar logo (Table sun mark and "abar" wordmark), from the brand kit's horizontal lockup.
 * A plain image: the SVG is served as it is, and diner pages skip next/image's client code.
 */
export function AbarLogo({
  tone = 'light',
  size = 'md',
  priority = false,
  className,
}: AbarLogoProps) {
  const asset = LOGO[tone];
  return (
    <img
      src={asset.src}
      width={asset.width}
      height={asset.height}
      alt={t('brand.name')}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      className={cn('w-fit shrink-0', HEIGHT[size], className)}
    />
  );
}
