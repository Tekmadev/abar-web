'use client';

import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

import type { Tone } from './status-icon';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: Tone;
  /** A single action such as Undo. `altText` tells screen readers how to do it another way. */
  action?: { label: string; altText: string; onAction: () => void };
  /** Milliseconds. Toasts with an action stay longer so there is time to use it. */
  duration?: number;
}

export interface ToastItem extends ToastOptions {
  id: number;
  open: boolean;
}

interface ToastApi {
  toast: (options: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export const DEFAULT_TOAST_DURATION = 5000;
export const ACTION_TOAST_DURATION = 8000;
/** How long a closed toast stays in the list so its exit animation can finish. */
export const TOAST_EXIT_MS = 400;
const MAX_TOASTS = 3;

// The toast UI (Radix Toast) loads the first time a toast is shown, so pages that never
// show one, like most diner pages, do not download it.
const ToastViewport = lazy(() =>
  import('./toast-viewport').then((module) => ({ default: module.ToastViewport })),
);

let nextId = 1;

/** Holds the toast queue. Mount once, near the root. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [used, setUsed] = useState(false);

  const dismiss = useCallback((id: number) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, open: false } : item)),
    );
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    const id = nextId++;
    setUsed(true);
    setItems((current) => [...current.slice(1 - MAX_TOASTS), { ...options, id, open: true }]);
    return id;
  }, []);

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext value={api}>
      {children}
      {used ? (
        <Suspense fallback={null}>
          <ToastViewport items={items} onDismiss={dismiss} onRemove={remove} />
        </Suspense>
      ) : null}
    </ToastContext>
  );
}

/** `const { toast } = useToast(); toast({ title: 'Saved', tone: 'success' })` */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>.');
  return api;
}
