'use client';

import { Dialog } from 'radix-ui';
import type { ReactNode, RefObject } from 'react';

import { cn } from '@/lib/cn';

import { CloseButton, Overlay, useReturnFocus } from './dialog-parts';
import { usePortalContainer } from './portal-host';

export interface ModalProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The element that opens the modal, usually a Button. */
  trigger?: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons at the bottom. Put the main action last. */
  actions?: ReactNode;
  /** Gets the focus on opening: a form's first field. Without it, the close button does. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/** Centered dialog for decisions on wide screens (dashboard, Orders). On phones prefer Sheet. */
export function Modal({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  actions,
  initialFocus,
  className,
}: ModalProps) {
  const returnFocus = useReturnFocus(initialFocus);
  const container = usePortalContainer();
  return (
    <Dialog.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal container={container ?? undefined}>
        <Overlay />
        <Dialog.Content
          {...returnFocus}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2*var(--abar-screen-margin))] w-[calc(100vw-2*var(--abar-screen-margin))] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto',
            'rounded-sheet bg-surface p-6 text-ink shadow-float',
            // A field that gets the focus in a long form shows with its label, off the edge.
            'scroll-py-24',
            'focus-visible:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in',
            className,
          )}
        >
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1 pt-2.5">
              <Dialog.Title className="font-heading text-h2 text-ink">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="text-body text-pretty text-muted">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <CloseButton className="-mt-1 -mr-3" />
          </div>
          {children}
          {actions ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{actions}</div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const ModalClose = Dialog.Close;
