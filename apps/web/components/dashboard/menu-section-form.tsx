'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { DraftSection, ServingWindow } from '@tekmadev/abar-shared/schemas';
import { type RefObject, type SubmitEvent, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { controlClasses, FieldError } from '@/components/ui/field-base';
import { Modal } from '@/components/ui/modal';
import { SelectInput } from '@/components/ui/select-input';
import { TextArea } from '@/components/ui/text-area';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { cn } from '@/lib/cn';
import { saveSectionAction, saveServingWindowAction } from '@/lib/dashboard/menu-actions';
import {
  checkTime,
  emptyTime,
  menuAnswer,
  type TimeField,
  type TypedTime,
  typedTime,
} from '@/lib/dashboard/menu-flow';
import { shortWeekday } from '@/lib/dashboard/reward-labels';
import { closesNextDay } from '@/lib/dashboard/setup-flow';

import { menuProblemText, servedText } from './menu-words';

const ALWAYS = '';
const NEW_TIME = 'new';
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const MAX_SECTION_NAME_LENGTH = 80;
const MAX_SECTION_DESCRIPTION_LENGTH = 500;
const MAX_TIME_NAME_LENGTH = 60;

/**
 * Adds a section, or changes one: its name, a line about it, and when it is served. A time
 * ("Lunch") is shared by every section that uses it, so it is made and changed here.
 */
export function SectionFormModal({
  open,
  restaurantId,
  menuId,
  section,
  windows,
  onClose,
  onDone,
  onDelete,
}: {
  open: boolean;
  restaurantId: string;
  menuId: string;
  /** Null adds one. */
  section: DraftSection | null;
  windows: readonly ServingWindow[];
  onClose: () => void;
  onDone: (name: string) => void;
  /** Asks, then deletes the section. Only for one that is there. */
  onDelete: () => void;
}) {
  // Made once, so trying again after a lost answer never adds a second one.
  const [sectionId] = useState(() => section?.id ?? crypto.randomUUID());
  const [newTimeId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(section?.name ?? '');
  const [description, setDescription] = useState(section?.description ?? '');
  const [served, setServed] = useState(section?.availability_id ?? ALWAYS);
  /** The time being made or changed; null while the section only points at one. */
  const [time, setTime] = useState<TypedTime | null>(null);
  const [wrong, setWrong] = useState<readonly (TimeField | 'name')[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const timeNameRef = useRef<HTMLInputElement>(null);
  const firstDayRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLInputElement>(null);

  const chosen = windows.find((window) => window.id === served);
  const solve = (...fields: (TimeField | 'name')[]) => {
    setWrong((last) => last.filter((field) => !fields.includes(field)));
  };
  const changeTime = (change: Partial<TypedTime>) => {
    setTime((last) => (last === null ? null : { ...last, ...change }));
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const checked = time === null ? null : checkTime(time);
    const problems: (TimeField | 'name')[] = [
      ...(name.trim() === '' ? (['name'] as const) : []),
      ...(checked?.problems ?? []),
    ];
    setWrong(problems);
    setProblem(null);
    if (problems.length > 0) {
      const places = { name: nameRef, timeName: timeNameRef, days: firstDayRef, times: startRef };
      const first = problems[0];
      if (first !== undefined) places[first].current?.focus();
      return;
    }
    setBusy(true);
    const result =
      checked === null
        ? ({ ok: true } as const)
        : await menuAnswer(saveServingWindowAction(restaurantId, checked.window));
    const saved = result.ok
      ? await menuAnswer(
          saveSectionAction(menuId, {
            id: sectionId,
            name,
            description,
            availability_id: checked?.window.id ?? (served === ALWAYS ? null : served),
          }),
        )
      : result;
    setBusy(false);
    if (saved.ok) onDone(name.trim());
    else setProblem(menuProblemText(saved.error));
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff(section === null ? 'menuPage.section.addTitle' : 'menuPage.section.editTitle')}
      initialFocus={nameRef}
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        {problem === null ? null : <Banner tone="danger" title={problem} />}
        <TextInput
          ref={nameRef}
          label={tStaff('menuPage.section.name')}
          hint={tStaff('menuPage.section.nameHint')}
          value={name}
          maxLength={MAX_SECTION_NAME_LENGTH}
          autoComplete="off"
          error={wrong.includes('name') ? tStaff('menuPage.errors.name') : undefined}
          onChange={(event) => {
            setName(event.target.value);
            solve('name');
          }}
        />
        <TextArea
          optional
          rows={2}
          label={tStaff('menuPage.section.description')}
          value={description}
          maxLength={MAX_SECTION_DESCRIPTION_LENGTH}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <div className="flex flex-col items-start gap-1">
          <SelectInput
            label={tStaff('menuPage.section.served')}
            className="flex w-full flex-col gap-1.5"
            value={served}
            onChange={(event) => {
              const next = event.target.value;
              setServed(next);
              setTime(next === NEW_TIME ? emptyTime(newTimeId) : null);
              solve('timeName', 'days', 'times');
            }}
          >
            <option value={ALWAYS}>{tStaff('menuPage.section.always')}</option>
            {windows.map((window) => (
              <option key={window.id} value={window.id}>
                {servedText(window)}
              </option>
            ))}
            <option value={NEW_TIME}>{tStaff('menuPage.section.newTime')}</option>
          </SelectInput>
          {chosen === undefined || time !== null ? null : (
            <TextButton
              size="touch"
              onClick={() => {
                setTime(typedTime(chosen));
              }}
            >
              {tStaff('menuPage.section.changeTime')}
            </TextButton>
          )}
        </div>
        {time === null ? null : (
          <TimeFields
            time={time}
            isNew={served === NEW_TIME}
            wrong={wrong}
            nameRef={timeNameRef}
            dayRef={firstDayRef}
            startRef={startRef}
            onChange={(change, solved) => {
              changeTime(change);
              solve(solved);
            }}
          />
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          {section === null ? null : (
            <TextButton size="touch" className="sm:mr-auto" disabled={busy} onClick={onDelete}>
              {tStaff('menuPage.section.delete')}
            </TextButton>
          )}
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('menuPage.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {tStaff('menuPage.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TimeFields({
  time,
  isNew,
  wrong,
  nameRef,
  dayRef,
  startRef,
  onChange,
}: {
  time: TypedTime;
  isNew: boolean;
  wrong: readonly (TimeField | 'name')[];
  nameRef: RefObject<HTMLInputElement | null>;
  dayRef: RefObject<HTMLButtonElement | null>;
  startRef: RefObject<HTMLInputElement | null>;
  onChange: (change: Partial<TypedTime>, solved: TimeField) => void;
}) {
  const id = useId();
  const daysWrong = wrong.includes('days');
  const timesWrong = wrong.includes('times');
  const hour = (key: 'start' | 'end', label: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="text-small font-semibold text-ink">{label}</span>
      <input
        ref={key === 'start' ? startRef : undefined}
        type="time"
        value={time[key]}
        aria-invalid={timesWrong ? true : undefined}
        aria-describedby={timesWrong ? `${id}-times` : undefined}
        onChange={(event) => {
          onChange({ [key]: event.target.value }, 'times');
        }}
        className={cn(controlClasses, 'tabular-nums')}
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-5 border-t border-line pt-5">
      <TextInput
        ref={nameRef}
        label={tStaff('menuPage.section.timeName')}
        hint={tStaff('menuPage.section.timeNameHint')}
        value={time.name}
        maxLength={MAX_TIME_NAME_LENGTH}
        autoComplete="off"
        error={wrong.includes('timeName') ? tStaff('menuPage.errors.name') : undefined}
        onChange={(event) => {
          onChange({ name: event.target.value }, 'timeName');
        }}
      />
      <div
        role="group"
        aria-labelledby={`${id}-days-label`}
        aria-describedby={daysWrong ? `${id}-days` : undefined}
        className="flex flex-col gap-1.5"
      >
        <p id={`${id}-days-label`} className="text-small font-semibold text-ink">
          {tStaff('menuPage.section.days')}
        </p>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEK.map((day) => (
            <Chip
              key={day}
              compact
              ref={day === 0 ? dayRef : undefined}
              selected={time.days.includes(day)}
              onClick={() => {
                onChange(
                  {
                    days: time.days.includes(day)
                      ? time.days.filter((each) => each !== day)
                      : [...time.days, day],
                  },
                  'days',
                );
              }}
            >
              {shortWeekday(day)}
            </Chip>
          ))}
        </div>
        {daysWrong ? (
          <FieldError id={`${id}-days`}>{tStaff('menuPage.errors.days')}</FieldError>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex gap-4">
          {hour('start', tStaff('menuPage.section.from'))}
          {hour('end', tStaff('menuPage.section.to'))}
        </div>
        {timesWrong ? (
          <FieldError id={`${id}-times`}>{tStaff('menuPage.errors.times')}</FieldError>
        ) : closesNextDay({ open: time.start, close: time.end }) ? (
          <p className="text-small text-muted">{tStaff('menuPage.section.nextDay')}</p>
        ) : null}
      </div>
      {isNew ? null : (
        <p className="text-small text-pretty text-muted">{tStaff('menuPage.section.timeNow')}</p>
      )}
    </div>
  );
}
