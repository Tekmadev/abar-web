'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { cva } from 'class-variance-authority';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

import { IconButton } from './button';
import { StatusIcon, type Tone } from './status-icon';

const bannerVariants = cva('flex items-start gap-3 rounded-card p-4 text-ink', {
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

export interface BannerProps {
  tone?: Tone;
  title: ReactNode;
  children?: ReactNode;
  /** A Button or link for the next step. */
  action?: ReactNode;
  /** Shows a dismiss button when set. */
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

/**
 * An inline message about the page (offline, a saved change, a problem).
 * Danger banners interrupt screen readers; the others wait politely.
 */
export function Banner({
  tone = 'info',
  title,
  children,
  action,
  onDismiss,
  dismissLabel = t('common.dismiss'),
  className,
}: BannerProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(bannerVariants({ tone }), className)}
    >
      <StatusIcon tone={tone} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-semibold">{title}</p>
        {children ? <div className="text-small text-ink">{children}</div> : null}
        {action ? <div className="mt-2 flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {onDismiss ? (
        <IconButton
          label={dismissLabel}
          icon={<X />}
          onClick={onDismiss}
          className="-my-3 -mr-3 shrink-0"
        />
      ) : null}
    </div>
  );
}
