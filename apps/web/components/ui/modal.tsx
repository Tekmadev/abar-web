'use client';

import { Dialog } from 'radix-ui';
import type { ReactNode, RefObject, SubmitEvent } from 'react';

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
  /** The buttons at its foot: one, or two with the main one last. */
  actions?: ReactNode;
  /** A quiet action apart from those, such as deleting what the form is about. */
  aside?: ReactNode;
  /** Makes the modal a form, with its fields as `children` and a submit button in `actions`. */
  onSubmit?: (event: SubmitEvent<HTMLFormElement>) => void;
  /** Gets the focus on opening: a form's first field. Without it, the close button does. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/**
 * Centered dialog for decisions on wide screens (dashboard, Orders). On phones prefer Sheet.
 * Its title and its buttons stay in view while what is between them scrolls. Where that would
 * leave too little room (`short`), all of it scrolls as one.
 */
export function Modal({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  actions,
  aside,
  onSubmit,
  initialFocus,
  className,
}: ModalProps) {
  const returnFocus = useReturnFocus(initialFocus);
  const container = usePortalContainer();
  const inside = (
    <>
      {description || children ? (
        <div
          className={cn(
            'flex min-h-0 flex-col gap-4 overflow-y-auto px-6 short:shrink-0 short:overflow-visible',
            description ? 'pt-1' : 'pt-4',
            actions ? 'pb-4' : 'pb-6',
            // A field that gets the focus shows with its label.
            'scroll-pt-10 scroll-pb-6',
          )}
        >
          {description ? (
            <Dialog.Description className="text-body text-pretty text-muted">
              {description}
            </Dialog.Description>
          ) : null}
          {children ? <div className="flex flex-col gap-5">{children}</div> : null}
        </div>
      ) : null}
      {actions ? <ModalActions aside={aside}>{actions}</ModalActions> : null}
    </>
  );
  return (
    <Dialog.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal container={container ?? undefined}>
        <Overlay />
        <Dialog.Content
          {...returnFocus}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2*var(--abar-screen-margin))] w-[calc(100vw-2*var(--abar-screen-margin))] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto',
            'rounded-sheet bg-surface text-ink shadow-float',
            'focus-visible:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in',
            className,
          )}
        >
          <div className="flex items-start gap-3 px-6 pt-5">
            <Dialog.Title className="min-w-0 flex-1 pt-3.5 font-heading text-h2 text-ink">
              {title}
            </Dialog.Title>
            <CloseButton className="-mr-3" />
          </div>
          {onSubmit === undefined ? (
            <div className={INSIDE}>{inside}</div>
          ) : (
            <form noValidate onSubmit={onSubmit} className={INSIDE}>
              {inside}
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const INSIDE = 'flex min-h-0 flex-col short:shrink-0';

/**
 * Side by side, sharing the width on a phone; where the words of two do not fit, each has a row
 * of its own, with the main one, last in the code, on top.
 */
function ModalActions({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        'relative flex flex-col-reverse gap-x-4 gap-y-1 px-6 pt-2 pb-6 sm:flex-row sm:items-center sm:justify-end',
        // What scrolls away above the buttons fades out instead of being cut.
        'before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-surface before:to-transparent short:before:hidden',
      )}
    >
      {aside ? <div className="flex justify-center sm:mr-auto">{aside}</div> : null}
      <div className="flex flex-wrap-reverse gap-2 max-sm:*:min-w-fit max-sm:*:flex-1">
        {children}
      </div>
    </div>
  );
}

export const ModalClose = Dialog.Close;
