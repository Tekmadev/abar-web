'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { Delete } from 'lucide-react';
import { useEffect, useEffectEvent, useId } from 'react';

import { cn } from '@/lib/cn';

import { Button } from './button';
import { StatusIcon } from './status-icon';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const keyClasses = [
  'flex h-16 items-center justify-center rounded-card bg-surface font-heading text-h1 text-ink ring-line select-none touch-manipulation',
  'transition-[background-color,transform] duration-(--abar-duration-fast) ease-move',
  'hover:bg-sunken focus-visible:focus-ring active:scale-95 active:bg-sunken disabled:pointer-events-none disabled:opacity-40',
];

export interface PinPadProps {
  value: string;
  onValueChange: (value: string) => void;
  /** "Unlock", or Enter on a keyboard, with at least `minLength` digits. */
  onSubmit: (value: string) => void;
  minLength: number;
  maxLength: number;
  submitLabel: string;
  error?: string;
  /** The PIN is being checked. */
  busy?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * A PIN typed on large keys: made for a shared tablet, where the system keyboard would cover half
 * the screen and remember what was typed. A real password field sits over the dots, so a
 * keyboard and a screen reader work as for any field; `inputmode="none"` keeps the system
 * keyboard away.
 */
export function PinPad({
  value,
  onValueChange,
  onSubmit,
  minLength,
  maxLength,
  submitLabel,
  error,
  busy = false,
  disabled = false,
  className,
}: PinPadProps) {
  const id = useId();
  const off = busy || disabled;
  const change = (next: string) => {
    if (!off) onValueChange(next.replace(/\D/g, '').slice(0, maxLength));
  };
  const submit = () => {
    if (!off && value.length >= minLength) onSubmit(value);
  };
  // A keyboard types into the PIN wherever the focus is, such as on a key just tapped.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onControl = event.target instanceof Element && event.target.closest('a, button') !== null;
    if (/^\d$/.test(event.key)) change(value + event.key);
    else if (event.key === 'Backspace') change(value.slice(0, -1));
    // On a button or link, Enter presses it. Anywhere else, such as on the page's heading, which
    // has the focus when the screen opens, it is "Unlock".
    else if (event.key === 'Enter' && !onControl) submit();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      onKeyDown(event);
    };
    document.addEventListener('keydown', listen);
    return () => {
      document.removeEventListener('keydown', listen);
    };
  }, []);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={cn('flex w-full flex-col gap-4', className)}
    >
      <div className="flex flex-col items-center gap-2">
        <label htmlFor={id} className="sr-only">
          {tStaff('redeem.pin.label')}
        </label>
        <div className="relative flex h-12 w-full max-w-56 items-center justify-center gap-4 rounded-input has-focus-visible:focus-ring">
          {Array.from({ length: Math.max(minLength, value.length) }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                'size-4 rounded-pill transition-[background-color] duration-(--abar-duration-fast) ease-move',
                index < value.length ? 'bg-ink' : 'bg-transparent ring-line-strong',
                error !== undefined && index >= value.length && 'ring-danger',
              )}
            />
          ))}
          <input
            id={id}
            type="password"
            inputMode="none"
            autoComplete="off"
            // Password managers have no business with a colleague's PIN on a shared tablet.
            data-1p-ignore
            data-lpignore="true"
            disabled={disabled}
            readOnly={busy}
            value={value}
            aria-invalid={error === undefined ? undefined : true}
            aria-describedby={`${id}-note`}
            onChange={(event) => {
              change(event.target.value);
            }}
            className="absolute inset-0 h-full w-full bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
          />
        </div>
        <p
          id={`${id}-note`}
          className={cn(
            'flex min-h-6 items-center gap-1.5 text-center text-small',
            error === undefined ? 'text-muted' : 'text-danger',
          )}
        >
          {error === undefined ? (
            tStaff('redeem.pin.hint')
          ) : (
            <>
              <StatusIcon tone="danger" className="size-4 shrink-0" />
              {error}
            </>
          )}
        </p>
        <p role="status" className="sr-only">
          {error ?? (value === '' ? '' : tStaffPlural('redeem.pin.typed', value.length))}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            disabled={disabled}
            className={cn(keyClasses)}
            onClick={() => {
              change(value + key);
            }}
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          className={cn(keyClasses, 'col-start-2')}
          onClick={() => {
            change(`${value}0`);
          }}
        >
          0
        </button>
        <button
          type="button"
          aria-label={tStaff('redeem.pin.delete')}
          disabled={disabled || value === ''}
          className={cn(keyClasses, 'bg-transparent shadow-none [&_svg]:size-7')}
          onClick={() => {
            change(value.slice(0, -1));
          }}
        >
          <Delete aria-hidden="true" />
        </button>
      </div>
      <Button
        type="submit"
        size="lg"
        fullWidth
        variant="ink"
        loading={busy}
        disabled={off || value.length < minLength}
      >
        {submitLabel}
      </Button>
    </form>
  );
}
