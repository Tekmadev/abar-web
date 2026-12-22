import { type BrandAsset } from '@/lib/brand/assets';

export interface BrandAnimationProps {
  /** One of the kit's animated SVGs. It starts when the picture loads. */
  moving: BrandAsset;
  /** What stands in its place with Reduce Motion on. */
  still: BrandAsset;
  /** Fetch it first: for a picture that is the first thing on the screen. */
  priority?: boolean;
  className?: string;
}

/**
 * One of the brand kit's animations, or the still symbol with Reduce Motion on: the `<source>`
 * media query runs in the page, where browsers do honour the setting (they do not pass it into an
 * SVG shown as an image). Decoration only, so what it means is said in words beside it.
 */
export function BrandAnimation({
  moving,
  still,
  priority = false,
  className,
}: BrandAnimationProps) {
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={still.src} />
      <img
        src={moving.src}
        width={moving.width}
        height={moving.height}
        alt=""
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        className={className}
      />
    </picture>
  );
}
