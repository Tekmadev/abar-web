'use client';

import { Tabs } from 'radix-ui';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cn } from '@/lib/cn';

import { segmentedListVariants, segmentVariants } from './segmented-variants';

/**
 * Two or three views of one list, side by side in a pill ("Active · 4 / Done today · 38").
 * Radix Tabs underneath: arrow keys move between them, and each tab names its panel. `header`
 * sits on a restaurant's coloured header bar; `page` on the page itself.
 */
export const SegmentedTabs = Tabs.Root;
export const SegmentedTabsContent = Tabs.Content;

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
    <Tabs.List
      aria-label={label}
      className={cn(segmentedListVariants({ tone }), className)}
      {...props}
    >
      {children}
    </Tabs.List>
  );
}

export type SegmentedTabProps = ComponentPropsWithRef<typeof Tabs.Trigger> & {
  tone?: 'page' | 'header';
};

export function SegmentedTab({ tone = 'page', className, ...props }: SegmentedTabProps) {
  return <Tabs.Trigger className={cn(segmentVariants({ tone }), className)} {...props} />;
}
