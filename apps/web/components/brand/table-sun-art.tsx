import { SYMBOL, SYMBOL_ARRIVE } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

import { BrandAnimation } from './brand-animation';

/**
 * Large, decorative Table sun for welcome screens. It plays once: everyone arrives at the table,
 * and your seat, which comes last, is pulled out for you. The motion stops within three seconds,
 * on the still symbol. With Reduce Motion on, only the still symbol shows. Hidden from screen
 * readers: the page says what matters in words.
 */
export function TableSunArt({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('aspect-square', className)}>
      {/* Often the largest thing on the first screen, so it is fetched first. */}
      <BrandAnimation moving={SYMBOL_ARRIVE} still={SYMBOL.light} priority className="size-full" />
    </div>
  );
}
