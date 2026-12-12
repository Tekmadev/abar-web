'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

import { IconButton } from './button';

/** Dimmed backdrop shared by Modal and Sheet. */
export function Overlay({ className, ...props }: ComponentPropsWithRef<typeof Dialog.Overlay>) {
  return (
    <Dialog.Overlay
      className={cn(
        'fixed inset-0 z-40 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in',
        className,
      )}
      {...props}
    />
  );
}

export function CloseButton({ className }: { className?: string }) {
  return (
    <Dialog.Close asChild>
      <IconButton label={t('common.close')} icon={<X />} className={cn('text-ink', className)} />
    </Dialog.Close>
  );
}
