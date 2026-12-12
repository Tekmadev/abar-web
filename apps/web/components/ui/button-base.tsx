import type { ComponentPropsWithRef, ReactNode } from 'react';

import { buttonVariants } from './button-variants';
import { Spinner } from './spinner';

// Button without Slot, the copy catalogue or tailwind-merge, for a screen with a tight
// JavaScript budget (the lead form). The caller passes the loading text, and `className`
// replaces the classes instead of merging with them: build it with `buttonVariants()`.

export type ButtonBaseProps = ComponentPropsWithRef<'button'> & {
  /** Shows a spinner, keeps the width and blocks clicks. */
  loading?: boolean;
  /** What screen readers hear while loading ("Loading"). */
  loadingLabel: string;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
};

export function ButtonBase({
  className = buttonVariants(),
  loading = false,
  loadingLabel,
  disabled,
  leadingIcon,
  trailingIcon,
  children,
  type,
  ...props
}: ButtonBaseProps) {
  return (
    <button
      type={type ?? 'button'}
      className={className}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          <Spinner className="absolute" />
          <span className="sr-only">{loadingLabel}</span>
          <span className="invisible inline-flex items-center gap-2" aria-hidden="true">
            {leadingIcon}
            {children}
            {trailingIcon}
          </span>
        </>
      ) : (
        <>
          {leadingIcon}
          {children}
          {trailingIcon}
        </>
      )}
    </button>
  );
}
