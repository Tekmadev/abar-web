'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { weekdayName } from '@tekmadev/abar-shared/rules';
import { Plus, X } from 'lucide-react';
import { type RefObject, useId } from 'react';

import { IconButton } from '@/components/ui/button';
import { controlClasses, FieldError } from '@/components/ui/field-base';
import { TextButton } from '@/components/ui/text-button';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/cn';
import {
  addPeriod,
  canAddPeriod,
  closesNextDay,
  copyToAll,
  type DayHours,
  removePeriod,
  setDayOpen,
  setPeriod,
} from '@/lib/dashboard/setup-flow';

export interface HoursFieldProps {
  week: readonly DayHours[];
  onChange: (week: DayHours[]) => void;
  /** What is wrong with a day's hours. */
  errorFor: (day: number) => string | undefined;
  /** The first day with something wrong, for the form to go to. */
  wrongDay: number | null;
  wrongRef: RefObject<HTMLDivElement | null>;
}

/** A restaurant's week: which days it opens, and when. A day can close in between. */
export function HoursField({ week, onChange, errorFor, wrongDay, wrongRef }: HoursFieldProps) {
  const firstOpen = week.find(({ periods }) => periods.length > 0);
  const same = week.every(
    ({ periods }) => JSON.stringify(periods) === JSON.stringify(firstOpen?.periods),
  );
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-line">
        {week.map((day) => (
          <li key={day.day}>
            <div
              ref={day.day === wrongDay ? wrongRef : undefined}
              tabIndex={-1}
              className="focus-visible:outline-none"
            >
              <DayRow
                day={day}
                error={errorFor(day.day)}
                onOpen={(open) => {
                  onChange(setDayOpen(week, day.day, open));
                }}
                onPeriod={(index, period) => {
                  onChange(setPeriod(week, day.day, index, period));
                }}
                onAdd={() => {
                  onChange(addPeriod(week, day.day));
                }}
                onRemove={(index) => {
                  onChange(removePeriod(week, day.day, index));
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {firstOpen === undefined || same ? null : (
        <TextButton
          size="touch"
          className="self-start"
          onClick={() => {
            onChange(copyToAll(week, firstOpen.day));
          }}
        >
          {tStaff('setup.hours.copy', { day: weekdayName(firstOpen.day, 'en') })}
        </TextButton>
      )}
    </div>
  );
}

function DayRow({
  day: { day, periods },
  error,
  onOpen,
  onPeriod,
  onAdd,
  onRemove,
}: {
  day: DayHours;
  error: string | undefined;
  onOpen: (open: boolean) => void;
  onPeriod: (index: number, period: { open: string; close: string }) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const name = weekdayName(day, 'en');
  const errorId = useId();
  const open = periods.length > 0;
  return (
    <div className="flex flex-col gap-2 py-2 sm:flex-row sm:items-start sm:gap-4">
      <Toggle
        label={name}
        aria-label={tStaff('setup.hours.openOn', { day: name })}
        showState={false}
        checked={open}
        onCheckedChange={onOpen}
        className="min-h-input sm:w-44 sm:shrink-0"
      />
      {open ? (
        <div className="flex min-w-0 flex-1 flex-col gap-2 pb-2 sm:pb-0">
          {periods.map((period, index) => {
            const words = index === 0 ? 'opens' : 'opensAgain';
            const closing = index === 0 ? 'closes' : 'closesAgain';
            const time = (key: 'open' | 'close', label: string) => (
              <input
                type="time"
                aria-label={label}
                aria-invalid={error === undefined ? undefined : true}
                aria-describedby={error === undefined ? undefined : errorId}
                value={period[key]}
                onChange={(event) => {
                  onPeriod(index, { ...period, [key]: event.target.value });
                }}
                // Two fit side by side on a phone without the clock, which a tap does not need.
                className={cn(
                  controlClasses,
                  'min-w-24 flex-1 px-3 tabular-nums max-sm:[&::-webkit-calendar-picker-indicator]:hidden',
                )}
              />
            );
            return (
              // Periods have no name of their own: their place in the day is who they are.

              <div key={index} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  {time('open', tStaff(`setup.hours.${words}`, { day: name }))}
                  <span aria-hidden="true" className="text-small text-muted">
                    {tStaff('setup.hours.to')}
                  </span>
                  {time('close', tStaff(`setup.hours.${closing}`, { day: name }))}
                  {index === 0 ? (
                    <IconButton
                      label={tStaff('setup.hours.addPeriodFor', { day: name })}
                      icon={<Plus />}
                      disabled={!canAddPeriod({ day, periods })}
                      onClick={onAdd}
                    />
                  ) : (
                    <IconButton
                      label={tStaff('setup.hours.removePeriodFor', { day: name })}
                      icon={<X />}
                      onClick={() => {
                        onRemove(index);
                      }}
                    />
                  )}
                </div>
                {closesNextDay(period) ? (
                  <p className="text-small text-muted">{tStaff('setup.hours.nextDay')}</p>
                ) : null}
              </div>
            );
          })}
          {error === undefined ? null : <FieldError id={errorId}>{error}</FieldError>}
        </div>
      ) : (
        <p className="hidden min-h-input items-center text-body text-muted sm:flex">
          {tStaff('setup.hours.closed')}
        </p>
      )}
    </div>
  );
}
