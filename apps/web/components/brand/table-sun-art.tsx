import { LOADER, LOADER_STILL } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

/**
 * Large, decorative Table sun for welcome screens. The brand loader plays twice (the table is
 * set, everyone arrives, your seat lands last), then gives way to the still symbol, so the
 * motion stops within five seconds. With Reduce Motion on, only the still symbol shows.
 * Hidden from screen readers: the page says what matters in words.
 */
export function TableSunArt({ className }: { className?: string }) {
  const loader = LOADER.light;
  const still = LOADER_STILL.light;
  return (
    <div aria-hidden="true" className={cn('relative aspect-square', className)}>
      <img
        src={still.src}
        width={still.width}
        height={still.height}
        alt=""
        decoding="async"
        className="absolute inset-0 size-full motion-safe:animate-settle-in"
      />
      {/* Often the largest thing on the first screen, so it is fetched first. */}
      <img
        src={loader.src}
        width={loader.width}
        height={loader.height}
        alt=""
        fetchPriority="high"
        className="absolute inset-0 size-full motion-safe:animate-settle-out motion-reduce:hidden"
      />
    </div>
  );
}
