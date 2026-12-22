'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { Check } from 'lucide-react';
import { Switch } from 'radix-ui';
import { type ComponentPropsWithRef, type ReactNode, useId, useState } from 'react';

import { cn } from '@/lib/cn';

export type ToggleProps = Omit<ComponentPropsWithRef<typeof Switch.Root>, 'children'> & {
  label: ReactNode;
  description?: ReactNode;
  /** Show "On" / "Off" next to the switch, so the state never relies on color alone. */
  showState?: boolean;
};

/**
 * An on/off switch with its label. The whole row is at least 48px tall. With large text the switch
 * goes under its words instead of squeezing them.
 */
export function Toggle({
  label,
  description,
  showState = true,
  className,
  id,
  checked,
  defaultChecked = false,
  onCheckedChange,
  disabled,
  ...props
}: ToggleProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const descriptionId = description ? `${switchId}-description` : undefined;
  const [inner, setInner] = useState(defaultChecked);
  const isOn = checked ?? inner;

  return (
    <div
      className={cn(
        'flex min-h-touch flex-wrap items-center gap-3',
        disabled && 'opacity-40',
        className,
      )}
    >
      <div className="flex min-w-28 flex-1 flex-col gap-0.5">
        <label
          htmlFor={switchId}
          className={cn('text-body font-medium text-ink', !disabled && 'cursor-pointer')}
        >
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-small text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <Switch.Root
        id={switchId}
        checked={isOn}
        disabled={disabled}
        aria-describedby={descriptionId}
        onCheckedChange={(next) => {
          if (checked === undefined) setInner(next);
          onCheckedChange?.(next);
        }}
        className={cn(
          'group relative flex shrink-0 items-center gap-3 rounded-pill',
          'focus-visible:focus-ring disabled:cursor-not-allowed',
          'after:absolute after:-inset-2 after:content-[""]',
        )}
        {...props}
      >
        {/* The state text sits inside the switch so it counts as part of the control
            (and is dimmed with it when disabled). The label gives the accessible name. */}
        {showState ? (
          <span aria-hidden="true" className="text-small font-semibold text-muted">
            {isOn ? t('a11y.on') : t('a11y.off')}
          </span>
        ) : null}
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex h-8 w-13 items-center rounded-pill bg-muted p-1',
            'transition-colors duration-(--abar-duration-base) ease-move group-data-[state=checked]:bg-success',
          )}
        >
          <Switch.Thumb
            className={cn(
              'flex size-6 items-center justify-center rounded-pill bg-surface text-success shadow-float',
              'transition-transform duration-(--abar-duration-base) ease-move data-[state=checked]:translate-x-5',
            )}
          >
            {isOn ? <Check aria-hidden="true" className="size-4" strokeWidth={3} /> : null}
          </Switch.Thumb>
        </span>
      </Switch.Root>
    </div>
  );
}
