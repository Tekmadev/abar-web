'use client';

import { cva } from 'class-variance-authority';
import { Tabs } from 'radix-ui';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Two or three views of one list, side by side in a pill ("Active · 4 / Done today · 38").
 * Radix Tabs underneath: arrow keys move between them, and each tab names its panel. `header`
 * sits on a restaurant's coloured header bar; `page` on the page itself.
 */
export const SegmentedTabs = Tabs.Root;
export const SegmentedTabsContent = Tabs.Content;

const listVariants = cva('inline-flex shrink-0 items-center gap-1 rounded-pill p-1', {
  variants: {
    tone: {
      page: 'bg-sunken',
      // An outline, not a tint: the header's own colour behind the tabs keeps its contrast.
      header: 'ring-on-header-soft',
    },
  },
  defaultVariants: { tone: 'page' },
});

const tabVariants = cva(
  [
    'inline-flex min-h-touch items-center justify-center gap-1.5 rounded-pill px-4 text-small font-semibold whitespace-nowrap tabular-nums',
    'transition-[background-color,color,box-shadow] duration-(--abar-duration-fast) ease-move',
    'focus-visible:focus-ring data-[state=active]:bg-surface data-[state=active]:text-ink',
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

export interface SegmentedTabsListProps extends Omit<
  ComponentPropsWithRef<typeof Tabs.List>,
  'children'
> {
  /** What the tabs choose between, for screen readers ("Orders"). */
  label: string;
  tone?: 'page' | 'header';
  children: ReactNode;
}

export function SegmentedTabsList({
  label,
  tone = 'page',
  className,
  children,
  ...props
}: SegmentedTabsListProps) {
  return (
    <Tabs.List aria-label={label} className={cn(listVariants({ tone }), className)} {...props}>
      {children}
    </Tabs.List>
  );
}

export type SegmentedTabProps = ComponentPropsWithRef<typeof Tabs.Trigger> & {
  tone?: 'page' | 'header';
};

export function SegmentedTab({ tone = 'page', className, ...props }: SegmentedTabProps) {
  return <Tabs.Trigger className={cn(tabVariants({ tone }), className)} {...props} />;
}
