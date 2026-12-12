import { t } from '@tekmadev/abar-shared/copy';
import { CircleExclamationPoint } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface FieldProps {
  /** Visible label. Every control needs one (brief section 5.9). */
  label: string;
  /** The id of the control the label points at. */
  htmlFor: string;
  hint?: string;
  /** Error text. Shown with an icon, never by color alone. */
  error?: string;
  optional?: boolean;
  /** Keep the label for screen readers only (search fields). */
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}

export function fieldIds(id: string) {
  return { hint: `${id}-hint`, error: `${id}-error` };
}

/** `aria-describedby` for a control: its error first, then its hint. */
export function describedBy(
  id: string,
  { hint, error }: { hint?: string; error?: string },
  extra: string[] = [],
) {
  const ids = fieldIds(id);
  const parts = [...extra, error ? ids.error : undefined, hint ? ids.hint : undefined].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/** Label, control, hint and error laid out the way every Abar form field is. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  optional,
  hideLabel,
  className,
  children,
}: FieldProps) {
  const ids = fieldIds(htmlFor);
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className={cn('text-small font-semibold text-ink', hideLabel && 'sr-only')}
      >
        {label}
        {optional ? (
          <span className="font-normal text-muted"> ({t('common.optional')})</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={ids.error} className="flex items-start gap-1.5 text-small font-medium text-danger">
          <CircleExclamationPoint
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
            strokeWidth={2.5}
          />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={ids.hint} className="text-small text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Shared look of a single-line control. Outlines are inset shadows, as on the canvas. */
export const controlClasses = cn(
  'h-input w-full rounded-input bg-surface px-4 text-body text-ink ring-line-strong',
  'transition-shadow duration-(--abar-duration-fast) ease-move',
  'placeholder:text-muted focus:ring-ink focus-visible:outline-none',
  'disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted aria-invalid:ring-danger',
);
