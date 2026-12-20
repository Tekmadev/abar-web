import { cva } from 'class-variance-authority';

/** The look of `SegmentedTabs` and `SegmentedLinks`: choices side by side in a pill. */
export const segmentedListVariants = cva(
  'inline-flex max-w-full shrink-0 flex-wrap items-center gap-1 rounded-pill p-1',
  {
    variants: {
      tone: {
        page: 'bg-sunken',
        // An outline, not a tint: the header's own colour behind the tabs keeps its contrast.
        header: 'ring-on-header-soft',
      },
    },
    defaultVariants: { tone: 'page' },
  },
);

export const segmentVariants = cva(
  [
    'inline-flex min-h-touch items-center justify-center gap-1.5 rounded-pill px-4 text-small font-semibold whitespace-nowrap tabular-nums',
    'transition-[background-color,color,box-shadow] duration-(--abar-duration-fast) ease-move focus-visible:focus-ring',
    'aria-[current=true]:bg-surface aria-[current=true]:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink',
  ],
  {
    variants: {
      tone: {
        page: 'text-muted hover:text-ink',
        header: 'text-on-header hover:ring-on-header',
      },
    },
    defaultVariants: { tone: 'page' },
  },
);
