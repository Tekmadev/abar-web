'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { MAX_OPTIONS_PER_CHOICE } from '@tekmadev/abar-shared/menu-limits';
import type { DraftChoice } from '@tekmadev/abar-shared/schemas';
import { Plus, X } from 'lucide-react';
import { type SubmitEvent, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceRow } from '@/components/ui/choice-row';
import { controlClasses, FieldError } from '@/components/ui/field-base';
import { Modal } from '@/components/ui/modal';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { cn } from '@/lib/cn';
import { saveChoiceAction } from '@/lib/dashboard/menu-actions';
import {
  checkChoice,
  CHOICE_RULES,
  type ChoiceField,
  cleanExtra,
  emptyOption,
  menuAnswer,
  type TypedChoice,
  typedChoice,
  type TypedOption,
} from '@/lib/dashboard/menu-flow';
import { cleanMoney, currencySymbol } from '@/lib/money';

import { choiceProblemText, menuProblemText } from './menu-words';

const MAX_CHOICE_NAME_LENGTH = 80;
const digits = (typed: string) => typed.replace(/\D/g, '').slice(0, 2);

/**
 * Makes a choice ("Choose a sauce"), or changes one. A choice can be on many dishes, so it is
 * saved on its own, apart from the dish it was opened from.
 */
export function ChoiceFormModal({
  open,
  menuId,
  choice,
  uses,
  currency,
  onClose,
  onDone,
  onDelete,
}: {
  open: boolean;
  menuId: string;
  /** Null makes one. */
  choice: DraftChoice | null;
  /** On how many dishes it is. */
  uses: number;
  currency: string;
  onClose: () => void;
  onDone: (choiceId: string) => void;
  onDelete: () => void;
}) {
  // Made once, so trying again after a lost answer never adds a second one.
  const [choiceId] = useState(() => choice?.id ?? crypto.randomUUID());
  const [typed, setTyped] = useState<TypedChoice>(() =>
    typedChoice(choice, () => crypto.randomUUID()),
  );
  const [details, setDetails] = useState(
    () => choice?.options.some((option) => option.is_default || !option.is_available) ?? false,
  );
  const [wrong, setWrong] = useState<readonly ChoiceField[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const minRef = useRef<HTMLInputElement>(null);
  const optionsRef = useRef<HTMLUListElement>(null);
  const id = useId();

  const change = (next: Partial<TypedChoice>, ...solved: ChoiceField[]) => {
    setTyped((last) => ({ ...last, ...next }));
    setWrong((last) => last.filter((field) => !solved.includes(field)));
  };
  const changeOption = (optionId: string, next: Partial<TypedOption>) => {
    change(
      {
        options: typed.options.map((option) =>
          option.id === optionId ? { ...option, ...next } : option,
        ),
      },
      'options',
      'optionsCount',
      'extra',
      'range',
    );
  };
  const errorFor = (...fields: ChoiceField[]) => {
    const field = fields.find((each) => wrong.includes(each));
    return field === undefined ? undefined : choiceProblemText(field, currency);
  };
  const optionsError = errorFor('optionsCount', 'options', 'extra');

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // React passes the event on through the portal, to the form of the dish this is opened from.
    event.stopPropagation();
    if (busy) return;
    const checked = checkChoice(choiceId, typed);
    setWrong(checked.problems);
    setProblem(null);
    const first = checked.problems[0];
    if (first !== undefined) {
      if (first === 'name') nameRef.current?.focus();
      else if (first === 'range' && typed.rule === 'custom') minRef.current?.focus();
      else optionsRef.current?.querySelector('input')?.focus();
      return;
    }
    setBusy(true);
    const result = await menuAnswer(saveChoiceAction(menuId, checked.choice));
    setBusy(false);
    if (result.ok) onDone(choiceId);
    else setProblem(menuProblemText(result.error));
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff(choice === null ? 'menuPage.choice.addTitle' : 'menuPage.choice.editTitle')}
      description={
        choice !== null && uses > 1 ? tStaffPlural('menuPage.choice.shared', uses) : undefined
      }
      initialFocus={nameRef}
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        {problem === null ? null : <Banner tone="danger" title={problem} />}
        <TextInput
          ref={nameRef}
          label={tStaff('menuPage.choice.name')}
          hint={tStaff('menuPage.choice.nameHint')}
          value={typed.name}
          maxLength={MAX_CHOICE_NAME_LENGTH}
          autoComplete="off"
          error={errorFor('name')}
          onChange={(event) => {
            change({ name: event.target.value }, 'name');
          }}
        />
        <fieldset className="flex flex-col">
          <legend className="text-small font-semibold text-ink">
            {tStaff('menuPage.choice.rule')}
          </legend>
          {CHOICE_RULES.map((rule) => (
            <ChoiceRow
              key={rule}
              type="radio"
              name={`${id}-rule`}
              label={tStaff(`menuPage.choice.rules.${rule}`)}
              checked={typed.rule === rule}
              onCheckedChange={() => {
                change({ rule }, 'range');
              }}
            />
          ))}
          {typed.rule === 'custom' ? (
            <div className="flex flex-col gap-4 pt-2">
              <div className="grid grid-cols-2 items-start gap-4">
                <TextInput
                  ref={minRef}
                  label={tStaff('menuPage.choice.min')}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={typed.min}
                  error={errorFor('range')}
                  onChange={(event) => {
                    change({ min: digits(event.target.value) }, 'range');
                  }}
                />
                <TextInput
                  label={tStaff('menuPage.choice.max')}
                  hint={tStaff('menuPage.choice.maxHint')}
                  inputMode="numeric"
                  autoComplete="off"
                  value={typed.max}
                  onChange={(event) => {
                    change({ max: digits(event.target.value) }, 'range');
                  }}
                />
              </div>
              <TextInput
                label={tStaff('menuPage.choice.free')}
                hint={tStaff('menuPage.choice.freeHint')}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={typed.free}
                onChange={(event) => {
                  change({ free: digits(event.target.value) }, 'range');
                }}
              />
            </div>
          ) : errorFor('range') === undefined ? null : (
            <FieldError id={`${id}-range`}>{errorFor('range')}</FieldError>
          )}
        </fieldset>

        <div
          role="group"
          aria-labelledby={`${id}-options`}
          aria-describedby={`${id}-options-${optionsError === undefined ? 'hint' : 'error'}`}
          className="flex flex-col gap-2"
        >
          <div className="flex items-baseline gap-2 text-small font-semibold text-ink">
            <p id={`${id}-options`} className="flex-1">
              {tStaff('menuPage.choice.options')}
            </p>
            {/* Over the prices; each field says its own name to screen readers. */}
            <p aria-hidden="true" className="w-28 shrink-0">
              {tStaff('menuPage.choice.extraPrice')}
            </p>
            <span className="w-10 shrink-0" />
          </div>
          <ul ref={optionsRef} className="flex flex-col gap-2">
            {typed.options.map((option, index) => (
              <OptionRow
                key={option.id}
                option={option}
                number={index + 1}
                currency={currency}
                details={details}
                wrong={optionsError !== undefined}
                onChange={(next) => {
                  changeOption(option.id, next);
                }}
                onRemove={
                  typed.options.length === 1
                    ? undefined
                    : () => {
                        change(
                          { options: typed.options.filter((each) => each.id !== option.id) },
                          'range',
                        );
                      }
                }
              />
            ))}
          </ul>
          {optionsError === undefined ? (
            <p id={`${id}-options-hint`} className="text-small text-muted">
              {tStaff('menuPage.choice.extraHint')}
            </p>
          ) : (
            <FieldError id={`${id}-options-error`}>{optionsError}</FieldError>
          )}
          <div className="flex flex-wrap items-center gap-x-5">
            {typed.options.length >= MAX_OPTIONS_PER_CHOICE ? null : (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Plus className="size-5" />}
                onClick={() => {
                  change(
                    { options: [...typed.options, emptyOption(crypto.randomUUID())] },
                    'range',
                  );
                }}
              >
                {tStaff('menuPage.choice.addOption')}
              </Button>
            )}
            {details ? null : (
              <TextButton
                size="touch"
                onClick={() => {
                  setDetails(true);
                }}
              >
                {tStaff('menuPage.choice.details')}
              </TextButton>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          {choice === null ? null : (
            <TextButton size="touch" className="sm:mr-auto" disabled={busy} onClick={onDelete}>
              {tStaff('menuPage.choice.delete')}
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

function OptionRow({
  option,
  number,
  currency,
  details,
  wrong,
  onChange,
  onRemove,
}: {
  option: TypedOption;
  number: number;
  currency: string;
  /** Show what is picked already and what is sold out. */
  details: boolean;
  wrong: boolean;
  onChange: (next: Partial<TypedOption>) => void;
  onRemove: (() => void) | undefined;
}) {
  const nameWrong = wrong && option.name.trim() === '';
  const symbol = currencySymbol(currency);
  return (
    <li className="flex flex-col">
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label={tStaff('menuPage.choice.option', { number })}
          aria-invalid={nameWrong ? true : undefined}
          value={option.name}
          maxLength={MAX_CHOICE_NAME_LENGTH}
          autoComplete="off"
          onChange={(event) => {
            onChange({ name: event.target.value });
          }}
          className={cn(controlClasses, 'min-w-0 flex-1')}
        />
        <span className="relative flex w-28 shrink-0 items-center">
          <span aria-hidden="true" className="pointer-events-none absolute start-4 text-muted">
            {symbol}
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={tStaff('menuPage.choice.extra', { number })}
            value={option.extra}
            autoComplete="off"
            onChange={(event) => {
              onChange({ extra: cleanExtra(event.target.value, cleanMoney) });
            }}
            className={cn(
              controlClasses,
              'pe-3 tabular-nums',
              symbol.length > 1 ? 'ps-14' : 'ps-8',
            )}
          />
        </span>
        <IconButton
          label={tStaff('menuPage.choice.removeOption', { number })}
          icon={<X />}
          variant="quiet"
          className="-mr-2"
          disabled={onRemove === undefined}
          onClick={onRemove}
        />
      </div>
      {details ? (
        <div className="flex flex-wrap gap-x-6 pt-2">
          <Checkbox
            label={tStaff('menuPage.choice.isDefault')}
            checked={option.isDefault}
            onCheckedChange={(next) => {
              onChange({ isDefault: next === true });
            }}
          />
          <Checkbox
            label={tStaff('menuPage.choice.soldOut')}
            checked={!option.isAvailable}
            onCheckedChange={(next) => {
              onChange({ isAvailable: next !== true });
            }}
          />
        </div>
      ) : null}
    </li>
  );
}
