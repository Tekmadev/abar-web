import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';

import { StatusIcon, type Tone } from './status-icon';

// Banner without the copy catalogue, tailwind-merge or the dismiss button, for a screen with
// a tight JavaScript budget (the lead form). `className` replaces the classes instead of
// merging with them: build it with `bannerVariants()`.

export const bannerVariants = cva('flex items-start gap-3 rounded-card p-4 text-ink', {
  variants: {
    tone: {
      info: 'bg-sunken [&>svg]:text-ink',
      success: 'bg-success-soft [&>svg]:text-success',
      warning: 'bg-reward-soft [&>svg]:text-ink',
      danger: 'bg-danger-soft [&>svg]:text-danger',
    },
  },
  defaultVariants: { tone: 'info' },
});

export interface BannerBaseProps {
  tone?: Tone;
  title: ReactNode;
  children?: ReactNode;
  /** A Button or link for the next step. */
  action?: ReactNode;
  /** Shown after the text, such as a dismiss button. */
  trailing?: ReactNode;
  /** Classes of the banner, in place of `bannerVariants({ tone })`. */
  className?: string;
}

/**
 * An inline message about the page (offline, a saved change, a problem).
 * Danger banners interrupt screen readers; the others wait politely.
 */
export function BannerBase({
  tone = 'info',
  title,
  children,
  action,
  trailing,
  className = bannerVariants({ tone }),
}: BannerBaseProps) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={className}>
      <StatusIcon tone={tone} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-semibold">{title}</p>
        {children ? <div className="text-small text-ink">{children}</div> : null}
        {action ? <div className="mt-2 flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {trailing}
    </div>
  );
}
