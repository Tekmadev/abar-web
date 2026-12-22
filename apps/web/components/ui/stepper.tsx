import { t } from '@tekmadev/abar-shared/copy';
import { Check } from 'lucide-react';

import { cn } from '@/lib/cn';

export interface StepperProps {
  steps: readonly string[];
  /** Zero-based index of the current step. Earlier steps count as done. */
  current: number;
  /** Earlier steps that were left for later, by index: these are not done. */
  later?: readonly number[];
  /** A name for the list, for screen readers ("Order progress"). */
  label?: string;
  className?: string;
}

type StepState = 'done' | 'current' | 'upcoming';

export function stepState(index: number, current: number): StepState {
  if (index < current) return 'done';
  if (index === current) return 'current';
  return 'upcoming';
}

const stateLabel = {
  done: () => t('a11y.stepDone'),
  current: () => t('a11y.stepCurrent'),
  upcoming: () => t('a11y.stepUpcoming'),
} as const;

/**
 * Numbered steps for multi-step flows such as owner setup (C1) and an order's progress (A7).
 * A `current` past the last step shows every step done.
 */
export function Stepper({ steps, current, later = [], label, className }: StepperProps) {
  return (
    <ol aria-label={label} className={cn('flex w-full items-start gap-2', className)}>
      {steps.map((step, index) => {
        const at = (step: number) =>
          step < current && later.includes(step) ? 'upcoming' : stepState(step, current);
        const state = at(index);
        // A line takes the color of the step it leaves: it stops at one that was left for later.
        return (
          <li
            key={step}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
          >
            <div className="flex w-full items-center">
              <span
                aria-hidden="true"
                className={cn(
                  'h-0.5 flex-1 rounded-pill',
                  index === 0 ? 'invisible' : at(index - 1) === 'done' ? 'bg-primary' : 'bg-line',
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-pill text-small font-semibold',
                  state === 'done' && 'bg-primary text-on-primary',
                  state === 'current' && 'bg-surface text-ink ring-ink',
                  state === 'upcoming' && 'bg-surface text-muted ring-line-strong',
                )}
              >
                {state === 'done' ? <Check className="size-4" strokeWidth={3} /> : index + 1}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'h-0.5 flex-1 rounded-pill',
                  index === steps.length - 1
                    ? 'invisible'
                    : state === 'done'
                      ? 'bg-primary'
                      : 'bg-line',
                )}
              />
            </div>
            <span
              className={cn(
                'text-caption',
                state === 'current' ? 'font-semibold text-ink' : 'text-muted',
              )}
            >
              {step}
              <span className="sr-only">
                {', '}
                {t('a11y.stepOf', { current: index + 1, total: steps.length })}
                {', '}
                {stateLabel[state]()}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
