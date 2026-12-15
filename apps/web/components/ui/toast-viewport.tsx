'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { X } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';

import { cn } from '@/lib/cn';

import { StatusIcon } from './status-icon';
import {
  ACTION_TOAST_DURATION,
  DEFAULT_TOAST_DURATION,
  TOAST_EXIT_MS,
  type ToastItem,
} from './toast';

interface ToastViewportProps {
  items: ToastItem[];
  onDismiss: (id: number) => void;
  onRemove: (id: number) => void;
}

/** Renders the toasts. Loaded on demand by ToastProvider. */
export function ToastViewport({ items, onDismiss, onRemove }: ToastViewportProps) {
  return (
    <ToastPrimitive.Provider swipeDirection="down" label={t('a11y.notifications')}>
      {items.map((item) => (
        <ToastPrimitive.Root
          key={item.id}
          open={item.open}
          onOpenChange={(open) => {
            if (!open) {
              onDismiss(item.id);
              window.setTimeout(() => {
                onRemove(item.id);
              }, TOAST_EXIT_MS);
            }
          }}
          // Errors interrupt screen readers; everything else waits its turn.
          type={item.tone === 'danger' ? 'foreground' : 'background'}
          duration={item.duration ?? (item.action ? ACTION_TOAST_DURATION : DEFAULT_TOAST_DURATION)}
          className={cn(
            'flex w-full items-start gap-3 rounded-card bg-ink p-4 pr-1 text-surface shadow-float',
            'data-[state=closed]:animate-fade-out data-[state=open]:animate-toast-in',
            'data-[swipe=end]:animate-fade-out data-[swipe=move]:translate-y-(--radix-toast-swipe-move-y)',
          )}
        >
          <StatusIcon tone={item.tone ?? 'info'} className="mt-0.5" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <ToastPrimitive.Title className="text-body font-semibold">
              {item.title}
            </ToastPrimitive.Title>
            {item.description ? (
              <ToastPrimitive.Description className="text-small opacity-90">
                {item.description}
              </ToastPrimitive.Description>
            ) : null}
          </div>
          {item.action ? (
            <ToastPrimitive.Action asChild altText={item.action.altText}>
              <button
                type="button"
                onClick={item.action.onAction}
                className="-my-3 h-touch shrink-0 rounded-pill px-3 text-body font-semibold underline underline-offset-4 focus-visible:focus-ring"
              >
                {item.action.label}
              </button>
            </ToastPrimitive.Action>
          ) : null}
          <ToastPrimitive.Close
            aria-label={t('common.dismiss')}
            className="-my-3 flex size-touch shrink-0 items-center justify-center rounded-pill focus-visible:focus-ring"
          >
            <X aria-hidden="true" className="size-5" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      {/* A page with a bar fixed at the bottom (the diner's "View order") sets
          --abar-toast-offset so toasts sit above it rather than over it. */}
      <ToastPrimitive.Viewport className="fixed inset-x-0 bottom-[var(--abar-toast-offset,0)] z-50 mx-auto flex w-full max-w-phone flex-col gap-2 p-screen outline-none" />
    </ToastPrimitive.Provider>
  );
}
