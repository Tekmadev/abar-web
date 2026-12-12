'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { X } from 'lucide-react';

import { cn } from '@/lib/cn';

import { BannerBase, type BannerBaseProps, bannerVariants } from './banner-base';
import { IconButton } from './button';

export type BannerProps = Omit<BannerBaseProps, 'trailing' | 'className'> & {
  /** Shows a dismiss button when set. */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Classes merged with the tone's classes. */
  className?: string;
};

/**
 * An inline message about the page (offline, a saved change, a problem).
 * Danger banners interrupt screen readers; the others wait politely.
 */
export function Banner({
  tone = 'info',
  onDismiss,
  dismissLabel = t('common.dismiss'),
  className,
  ...props
}: BannerProps) {
  return (
    <BannerBase
      {...props}
      tone={tone}
      className={cn(bannerVariants({ tone }), className)}
      trailing={
        onDismiss ? (
          <IconButton
            label={dismissLabel}
            icon={<X />}
            onClick={onDismiss}
            className="-my-3 -mr-3 shrink-0"
          />
        ) : undefined
      }
    />
  );
}
