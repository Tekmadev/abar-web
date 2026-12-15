'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type ComponentPropsWithRef, useRef } from 'react';

import { cn } from '@/lib/cn';

import { IconButton } from './button';

/**
 * Gives focus back to whatever had it when the dialog opened (a dish's row, a "+"), as Radix
 * does only for its own trigger. Spread on `Dialog.Content`.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    // Runs before focus moves into the dialog, so the opener still has it.
    onOpenAutoFocus: () => {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    },
    onCloseAutoFocus: (event: Event) => {
      const target = opener.current;
      opener.current = null;
      if (target?.isConnected) {
        event.preventDefault();
        target.focus();
      }
    },
  };
}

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
