'use client';

import { Dialog } from 'radix-ui';
import type { ReactNode, RefObject } from 'react';

import { cn } from '@/lib/cn';

import { CloseButton, Overlay, useReturnFocus } from './dialog-parts';
import { usePortalContainer } from './portal-host';
import { useVisibleArea } from './use-visible-area';

export interface SheetProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Sticky footer, for the main action. */
  footer?: ReactNode;
  /**
   * For a conversation: the sheet is as tall as it can be from the start, so it does not grow as
   * answers come in, and its footer stays above an on-screen keyboard. Needs `open`.
   */
  fill?: boolean;
  /** What gets the focus on opening, in place of the close button. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/** Bottom sheet for phones (item details, cart, filters). Closes with Esc, the X or a tap outside. */
export function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  fill = false,
  initialFocus,
  className,
}: SheetProps) {
  const returnFocus = useReturnFocus(initialFocus);
  useVisibleArea(fill && open === true);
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
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-phone flex-col',
            'rounded-t-sheet bg-surface text-ink shadow-sheet',
            fill &&
              'bottom-[var(--abar-keyboard,0px)] h-[calc(var(--abar-visible-height,100dvh)-2rem)] max-h-none',
            'focus-visible:outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
            className,
          )}
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-pill bg-line" />
          <div className="flex items-start gap-3 px-screen pt-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1 pt-2.5">
              <Dialog.Title className="font-heading text-h2 text-ink">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="text-body text-muted">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <CloseButton className="-mr-3" />
          </div>
          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto px-screen py-4',
              // What is inside can size itself to what is visible of it (`100cqh`).
              fill && '[container-type:size]',
            )}
          >
            {children}
          </div>
          {footer ? (
            <div className="border-t border-line px-screen pt-3 pb-[max(var(--abar-screen-margin),env(safe-area-inset-bottom))]">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const SheetClose = Dialog.Close;
