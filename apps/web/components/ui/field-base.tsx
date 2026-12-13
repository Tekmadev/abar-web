import { clsx } from 'clsx';
import { CircleExclamationPoint } from 'lucide-react';
import type { ReactNode } from 'react';

// Kept apart from field.tsx, as button-variants.ts is from button.tsx: no copy catalogue and
// no tailwind-merge. A screen with a tight JavaScript budget (the lead form on the
// opening-soon page) builds its fields from these and passes its strings in, and the kit's
// Field adds the copy and the class merging on top, so both look and behave the same.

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

/** The outer wrapper of every field. */
export const fieldClasses = 'flex flex-col gap-1.5';

/** Shared look of a single-line control. Outlines are inset shadows, as on the canvas. */
export const controlClasses = [
  'h-input w-full rounded-input bg-surface px-4 text-body text-ink ring-line-strong',
  'transition-shadow duration-(--abar-duration-fast) ease-move',
  'placeholder:text-muted focus:ring-ink focus-visible:outline-none',
  'disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted aria-invalid:ring-danger',
].join(' ');

export interface FieldBaseProps {
  /** Visible label. Every control needs one (brief section 5.9). */
  label: string;
  /** The id of the control the label points at. */
  htmlFor: string;
  hint?: string;
  /** Error text. Shown with an icon, never by color alone. */
  error?: string;
  /** The word after the label of an optional field ("Optional"); no marker when unset. */
  optionalText?: string;
  /** Keep the label for screen readers only (search fields). */
  hideLabel?: boolean;
  /** Classes of the outer wrapper, in place of `fieldClasses`. */
  className?: string;
  children: ReactNode;
}

/**
 * A field's error: text with an icon, never color alone. Point the control's
 * `aria-describedby` at its id.
 */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-small font-medium text-danger">
      <CircleExclamationPoint
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0"
        strokeWidth={2.5}
      />
      <span>{children}</span>
    </p>
  );
}

/** Label, control, hint and error laid out the way every Abar form field is. */
export function FieldBase({
  label,
  htmlFor,
  hint,
  error,
  optionalText,
  hideLabel,
  className = fieldClasses,
  children,
}: FieldBaseProps) {
  const ids = fieldIds(htmlFor);
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className={clsx('text-small font-semibold text-ink', hideLabel && 'sr-only')}
      >
        {label}
        {optionalText ? <span className="font-normal text-muted"> ({optionalText})</span> : null}
      </label>
      {children}
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
      {hint ? (
        <p id={ids.hint} className="text-small text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
