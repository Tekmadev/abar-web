import { cn } from '@/lib/cn';

import { segmentedListVariants, segmentVariants } from './segmented-variants';

export interface SegmentedLink {
  href: string;
  label: string;
  current: boolean;
}

/**
 * Two to four views of one page, each with an address of its own ("7 days / 30 days / 90 days").
 * Looks like `SegmentedTabs`; use that when nothing has to be loaded for another view.
 */
export function SegmentedLinks({
  label,
  links,
  className,
}: {
  /** What the links choose between, for screen readers. */
  label: string;
  links: readonly SegmentedLink[];
  className?: string;
}) {
  return (
    <nav aria-label={label} className={className}>
      <ul className={cn(segmentedListVariants(), 'max-sm:flex')}>
        {links.map(({ href, label: text, current }) => (
          <li key={href} className="max-sm:flex-1">
            <a
              href={href}
              aria-current={current ? 'true' : undefined}
              className={cn(segmentVariants(), 'max-sm:w-full')}
            >
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
