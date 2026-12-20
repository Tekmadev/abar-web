'use client';

import {
  ALLERGEN_CODES,
  type AllergenCode,
  DIET_CODES,
  type TagStatus,
} from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_CHOICES_PER_DISH, MAX_SIZES_PER_DISH } from '@tekmadev/abar-shared/menu-limits';
import { dinerTags, priceLabel } from '@tekmadev/abar-shared/rules';
import {
  DISH_AVAILABILITIES,
  type DishAvailability,
  type DraftChoice,
  type DraftDish,
  type DraftMenu,
} from '@tekmadev/abar-shared/schemas';
import { ArrowLeft, ArrowUp, Plus, X } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useId, useRef, useState } from 'react';

import { DishFactsLine, PhotoTile } from '@/components/diner/parts';
import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { FieldError } from '@/components/ui/field-base';
import { keepFocusInView } from '@/components/ui/keep-focus-in-view';
import { MoneyInput } from '@/components/ui/money-input';
import { SelectInput } from '@/components/ui/select-input';
import { TextArea } from '@/components/ui/text-area';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import {
  checkDish,
  confirmTags,
  dietConflicts,
  type DishField,
  hasUnconfirmed,
  HIGHLIGHT_BADGES,
  isPrice,
  setTag,
  SPICE_LEVELS,
  tagsWith,
  typedAsGuestsSee,
  type TypedDish,
  type TypedSize,
  type TypedTags,
  usesOf,
} from '@/lib/dashboard/menu-flow';
import { dishFacts, groupHint, mediaUrl, priceText } from '@/lib/restaurants/labels';

import { DishPhoto } from './dish-photo';
import { ChoiceFormModal } from './menu-choice-form';
import { dietConflictText, dishProblemText, reviewQuestionTexts } from './menu-words';
import { SetupSection } from './setup-parts';

const MAX_DISH_NAME_LENGTH = 120;
const MAX_DISH_DESCRIPTION_LENGTH = 1000;
const MAX_SIZE_NAME_LENGTH = 60;
const MAX_PORTION_LENGTH = 60;
const MAX_PAIRING_LENGTH = 200;
const emptySize = (): TypedSize => ({ id: crypto.randomUUID(), name: '', price: '' });

export interface DishEditorProps {
  draft: DraftMenu;
  /** The dish as it is saved; null for a new one. */
  dish: DraftDish | null;
  dishId: string;
  typed: TypedDish;
  onType: (typed: TypedDish) => void;
  currency: string;
  /** What the kitchen says right now, for a dish guests already see. */
  availability: DishAvailability | null;
  onAvailability: (state: DishAvailability) => void;
  /** What went wrong with the last try to save. */
  problem: string | null;
  saving: 'save' | 'another' | null;
  /** `another`: straight on to a new dish in the same section. */
  onSave: (then: 'save' | 'another') => void;
  onLeave: () => void;
  onDelete: () => void;
  /** Asks, then deletes the choice. */
  onDeleteChoice: (choice: DraftChoice, uses: number) => void;
}

/**
 * C2: everything about one dish, on a page of its own. What is typed lives in the menu editor, so
 * going back to the menu and returning loses nothing. Only "On the menu today" acts at once.
 */
export function DishEditor({
  draft,
  dish,
  dishId,
  typed,
  onType,
  currency,
  availability,
  onAvailability,
  problem,
  saving,
  onSave,
  onLeave,
  onDelete,
  onDeleteChoice,
}: DishEditorProps) {
  const [wrong, setWrong] = useState<readonly DishField[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = saving !== null;

  const change = (next: Partial<TypedDish>, ...solved: DishField[]) => {
    onType({ ...typed, ...next });
    setWrong((last) => last.filter((field) => !solved.includes(field)));
  };
  const errorFor = (field: Exclude<DishField, 'diet'>) =>
    wrong.includes(field) ? dishProblemText(field, currency) : undefined;

  const save = (then: 'save' | 'another') => {
    if (busy) return;
    const { problems } = checkDish(dishId, typed);
    setWrong(problems);
    const first = problems[0];
    if (first === undefined) {
      onSave(then);
      return;
    }
    // After the marked fields are drawn: one may have just opened.
    requestAnimationFrame(() => {
      const place = formRef.current?.querySelector(`[data-field~="${first}"]`);
      const control = place?.matches('input, textarea')
        ? place
        : (place?.querySelector('[aria-invalid="true"]') ?? place?.querySelector('input, button'));
      if (control instanceof HTMLElement) control.focus();
    });
  };

  const title = dish?.name ?? tStaff('menuPage.dish.newTitle');
  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        save('save');
      }}
      className="flex max-w-5xl flex-col gap-5"
    >
      <div className="flex flex-col items-start gap-1">
        <TextButton size="touch" className="gap-1.5 no-underline hover:underline" onClick={onLeave}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {tStaff('menuPage.dish.back', { menu: draft.name })}
        </TextButton>
        {/* Focused when the page opens, so screen readers start at the dish. */}
        <h1
          tabIndex={-1}
          data-dish-title
          className="font-heading text-h1 wrap-anywhere text-ink focus-visible:outline-none"
        >
          {title}
        </h1>
      </div>
      {problem === null ? null : <Banner tone="danger" title={problem} />}
      {dish?.needs_review === true ? (
        <Banner tone="warning" title={tStaff('menuPage.dish.check')}>
          <ul className="flex flex-col">
            {reviewQuestionTexts(dish).map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </Banner>
      ) : null}

      {/* On a phone "On the menu today" comes first: during service it is what the dish is opened for. */}
      {/* The margins keep the field in focus clear of the bar below (WCAG 2.4.11). */}
      <div
        ref={keepFocusInView}
        className="grid items-start gap-5 **:scroll-mb-36 lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[auto_1fr] lg:gap-x-8"
      >
        {availability === null ? null : (
          <AvailabilityCard state={availability} onChange={onAvailability} />
        )}
        <div className="flex min-w-0 flex-col gap-5 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <SetupSection title={tStaff('menuPage.dish.about')}>
            <TextInput
              data-field="name"
              label={tStaff('menuPage.dish.name')}
              value={typed.name}
              maxLength={MAX_DISH_NAME_LENGTH}
              autoComplete="off"
              error={errorFor('name')}
              onChange={(event) => {
                change({ name: event.target.value }, 'name');
              }}
            />
            <TextArea
              optional
              label={tStaff('menuPage.dish.description')}
              hint={tStaff('menuPage.dish.descriptionHint')}
              value={typed.description}
              maxLength={MAX_DISH_DESCRIPTION_LENGTH}
              onChange={(event) => {
                change({ description: event.target.value });
              }}
            />
            {draft.sections.length < 2 ? null : (
              <SelectInput
                label={tStaff('menuPage.dish.section')}
                value={typed.sectionId}
                onChange={(event) => {
                  change({ sectionId: event.target.value });
                }}
              >
                {draft.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </SelectInput>
            )}
            <PriceFields
              typed={typed}
              currency={currency}
              errors={{
                price: errorFor('price'),
                sizes: errorFor('sizesCount') ?? errorFor('sizes'),
              }}
              onChange={(next) => {
                change(next, 'price', 'sizes', 'sizesCount');
              }}
            />
          </SetupSection>

          <DishPhoto
            restaurantId={draft.restaurant_id}
            path={typed.photoPath}
            onChange={(photoPath) => {
              change({ photoPath });
            }}
          />

          <AllergenSection
            dish={dish}
            tags={typed.tags}
            wrong={wrong.includes('diet')}
            onChange={(tags) => {
              change({ tags }, 'diet');
            }}
          />

          <ChoicesSection
            draft={draft}
            choiceIds={typed.choiceIds}
            currency={currency}
            onChange={(choiceIds) => {
              change({ choiceIds });
            }}
            onDelete={onDeleteChoice}
          />

          <SetupSection title={tStaff('menuPage.dish.highlights.title')}>
            <ChipGroup label={tStaff('menuPage.dish.highlights.badges')}>
              {HIGHLIGHT_BADGES.map((badge) => (
                <Chip
                  key={badge}
                  selected={typed.badges.includes(badge)}
                  onClick={() => {
                    change({
                      badges: HIGHLIGHT_BADGES.filter(
                        (each) => typed.badges.includes(each) !== (each === badge),
                      ),
                    });
                  }}
                >
                  {t(`badges.${badge}`)}
                </Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={tStaff('menuPage.dish.highlights.spice')}>
              <Chip
                selected={typed.spice === 0}
                onClick={() => {
                  change({ spice: 0 });
                }}
              >
                {tStaff('menuPage.dish.highlights.notSpicy')}
              </Chip>
              {SPICE_LEVELS.map((level) => (
                <Chip
                  key={level}
                  selected={typed.spice === level}
                  onClick={() => {
                    change({ spice: level });
                  }}
                >
                  {t(`badges.spicy_level_${level}`)}
                </Chip>
              ))}
            </ChipGroup>
          </SetupSection>

          <SetupSection title={tStaff('menuPage.dish.more.title')}>
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <TextInput
                optional
                label={tStaff('menuPage.dish.more.portion')}
                hint={tStaff('menuPage.dish.more.portionHint')}
                value={typed.portion}
                maxLength={MAX_PORTION_LENGTH}
                autoComplete="off"
                onChange={(event) => {
                  change({ portion: event.target.value });
                }}
              />
              <TextInput
                optional
                data-field="calories"
                label={tStaff('menuPage.dish.more.calories')}
                value={typed.calories}
                inputMode="numeric"
                autoComplete="off"
                inputClassName="tabular-nums"
                error={errorFor('calories')}
                onChange={(event) => {
                  change(
                    { calories: event.target.value.replace(/\D/g, '').slice(0, 5) },
                    'calories',
                  );
                }}
              />
            </div>
            <TextInput
              optional
              label={tStaff('menuPage.dish.more.pairing')}
              value={typed.pairing}
              maxLength={MAX_PAIRING_LENGTH}
              autoComplete="off"
              onChange={(event) => {
                change({ pairing: event.target.value });
              }}
            />
            <TextArea
              optional
              rows={2}
              data-field="notes"
              label={tStaff('menuPage.dish.more.notes')}
              hint={tStaff('menuPage.dish.more.notesHint')}
              value={typed.notes}
              error={errorFor('notes')}
              onChange={(event) => {
                change({ notes: event.target.value }, 'notes');
              }}
            />
          </SetupSection>
          {dish === null ? null : (
            <TextButton size="touch" className="self-start" disabled={busy} onClick={onDelete}>
              {tStaff('menuPage.dish.delete')}
            </TextButton>
          )}
        </div>

        <GuestView dishId={dishId} typed={typed} currency={currency} />
      </div>

      <div className="sticky bottom-0 z-10 -mx-screen -mb-6 flex flex-wrap items-center gap-2 border-t border-line bg-surface px-screen py-3 lg:-mx-9 lg:-mb-8 lg:px-9">
        <Button type="submit" loading={saving === 'save'} disabled={busy} className="max-sm:flex-1">
          {tStaff('menuPage.dish.save')}
        </Button>
        {dish === null ? (
          <Button
            variant="secondary"
            loading={saving === 'another'}
            disabled={busy}
            className="max-sm:order-last max-sm:w-full"
            onClick={() => {
              save('another');
            }}
          >
            {tStaff('menuPage.dish.saveAndNew')}
          </Button>
        ) : null}
        <Button variant="tertiary" disabled={busy} onClick={onLeave}>
          {tStaff('menuPage.dish.cancel')}
        </Button>
      </div>
    </form>
  );
}

function ChipGroup({
  label,
  hint,
  children,
  ...props
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  'data-field'?: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2" {...props}>
      <p id={id} className="text-small font-semibold text-ink">
        {label}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint}
    </div>
  );
}

function PriceFields({
  typed,
  currency,
  errors,
  onChange,
}: {
  typed: TypedDish;
  currency: string;
  errors: { price: string | undefined; sizes: string | undefined };
  onChange: (next: Partial<TypedDish>) => void;
}) {
  const id = useId();
  const { sizes } = typed;
  const named = sizes.filter((size) => size.name.trim() !== '');
  const changeSize = (sizeId: string, next: Partial<TypedSize>) => {
    onChange({ sizes: sizes.map((size) => (size.id === sizeId ? { ...size, ...next } : size)) });
  };
  return (
    <div className="flex flex-col gap-3">
      {/* First, so it stays where it is when the price below it turns into sizes. */}
      <Checkbox
        label={tStaff('menuPage.dish.hasSizes')}
        checked={typed.hasSizes}
        onCheckedChange={(next) => {
          onChange({
            hasSizes: next === true,
            sizes: next === true && sizes.length === 0 ? [emptySize(), emptySize()] : sizes,
          });
        }}
      />
      {typed.hasSizes ? (
        <div
          role="group"
          aria-labelledby={`${id}-sizes`}
          aria-describedby={errors.sizes === undefined ? undefined : `${id}-sizes-error`}
          data-field="sizes sizesCount"
          className="flex flex-col gap-2"
        >
          <p id={`${id}-sizes`} className="text-small font-semibold text-ink">
            {tStaff('menuPage.dish.sizes.label')}
          </p>
          {sizes.map((size, index) => {
            const number = index + 1;
            const started = size.name.trim() !== '' || size.price !== '';
            const invalid = errors.sizes !== undefined && (started || index === 0);
            return (
              <div key={size.id} className="flex items-center gap-2">
                <TextInput
                  label={tStaff('menuPage.dish.sizes.name', { number })}
                  className="min-w-0 flex-1 gap-0 [&>label]:sr-only"
                  placeholder={index === 0 ? tStaff('menuPage.dish.sizes.namePlaceholder') : ''}
                  value={size.name}
                  maxLength={MAX_SIZE_NAME_LENGTH}
                  autoComplete="off"
                  aria-invalid={invalid && size.name.trim() === '' ? true : undefined}
                  onChange={(event) => {
                    changeSize(size.id, { name: event.target.value });
                  }}
                />
                <MoneyInput
                  label={tStaff('menuPage.dish.sizes.price', { number })}
                  className="w-32 shrink-0 gap-0 [&>label]:sr-only"
                  currency={currency}
                  value={size.price}
                  aria-invalid={invalid && !isPrice(size.price) ? true : undefined}
                  onValueChange={(price) => {
                    changeSize(size.id, { price });
                  }}
                />
                <IconButton
                  label={tStaff('menuPage.dish.sizes.remove', { number })}
                  icon={<X />}
                  variant="quiet"
                  className="-mr-2"
                  disabled={sizes.length === 1}
                  onClick={() => {
                    onChange({ sizes: sizes.filter((each) => each.id !== size.id) });
                  }}
                />
              </div>
            );
          })}
          {errors.sizes === undefined ? null : (
            <FieldError id={`${id}-sizes-error`}>{errors.sizes}</FieldError>
          )}
          {sizes.length >= MAX_SIZES_PER_DISH ? null : (
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              leadingIcon={<Plus className="size-5" />}
              onClick={() => {
                onChange({ sizes: [...sizes, emptySize()] });
              }}
            >
              {tStaff('menuPage.dish.sizes.add')}
            </Button>
          )}
          {named.length < 2 ? null : (
            <SelectInput
              label={tStaff('menuPage.dish.sizes.usual')}
              hint={tStaff('menuPage.dish.sizes.usualHint')}
              className="flex flex-col gap-1.5 pt-3"
              value={named.find((size) => size.id === typed.usualSize)?.id ?? named[0]?.id}
              onChange={(event) => {
                onChange({ usualSize: event.target.value });
              }}
            >
              {named.map((size) => (
                <option key={size.id} value={size.id}>
                  {size.name}
                </option>
              ))}
            </SelectInput>
          )}
        </div>
      ) : (
        <MoneyInput
          data-field="price"
          label={tStaff('menuPage.dish.price')}
          hint={typed.price === '' ? tStaff('menuPage.dish.priceHint') : undefined}
          className="max-w-48"
          currency={currency}
          value={typed.price}
          error={errors.price}
          onValueChange={(price) => {
            onChange({ price });
          }}
        />
      )}
    </div>
  );
}

/** What an allergen can be marked as, and whether it is shown before "more" is opened. */
const ALLERGEN_GROUPS = [
  { status: 'contains', label: 'menuPage.dish.allergens.contains', first: true },
  { status: 'may_contain', label: 'menuPage.dish.allergens.mayContain', first: true },
  { status: 'free_of', label: 'menuPage.dish.allergens.freeOf', first: false },
  { status: 'ask_staff', label: 'menuPage.dish.allergens.askStaff', first: false },
] as const satisfies { status: TagStatus; label: string; first: boolean }[];

function AllergenSection({
  dish,
  tags,
  wrong,
  onChange,
}: {
  dish: DraftDish | null;
  tags: TypedTags;
  wrong: boolean;
  onChange: (tags: TypedTags) => void;
}) {
  const [more, setMore] = useState(() =>
    ALLERGEN_GROUPS.some(
      ({ status, first }) => !first && tagsWith(tags, ALLERGEN_CODES, status).length > 0,
    ),
  );
  const unconfirmed = dish?.tags.filter((tag) => !tag.confirmed) ?? [];
  const conflicts = dietConflicts(tags);
  const errorId = useId();

  const toggle = (code: AllergenCode, status: TagStatus) => {
    onChange(setTag(tags, code, tags[code]?.status === status ? null : status));
  };
  return (
    <SetupSection
      title={tStaff('menuPage.dish.allergens.title')}
      body={tStaff('menuPage.dish.allergens.body')}
    >
      {unconfirmed.length === 0 ? null : (
        <Banner tone="warning" title={tStaff('menuPage.dish.allergens.unconfirmed')}>
          <Checkbox
            label={tStaff('menuPage.dish.allergens.agree')}
            checked={!hasUnconfirmed(tags)}
            onCheckedChange={(next) => {
              if (next === true) {
                onChange(confirmTags(tags));
                return;
              }
              // Back to what the AI read, for the ones nobody changed since.
              const read = new Map(unconfirmed.map(({ code, status }) => [code, status]));
              onChange(
                Object.fromEntries(
                  Object.entries(tags).map(([code, tag]) => [
                    code,
                    { ...tag, confirmed: read.get(code as AllergenCode) !== tag.status },
                  ]),
                ),
              );
            }}
            className="pt-2"
          />
        </Banner>
      )}
      {ALLERGEN_GROUPS.map(({ status, label, first }) =>
        first || more ? (
          <ChipGroup key={status} label={tStaff(label)}>
            {ALLERGEN_CODES.map((code) => (
              <Chip
                key={code}
                selected={tags[code]?.status === status}
                onClick={() => {
                  toggle(code, status);
                }}
              >
                {t(`tags.${code}`)}
              </Chip>
            ))}
          </ChipGroup>
        ) : null,
      )}
      {more ? null : (
        <TextButton
          size="touch"
          className="-my-2 self-start"
          onClick={() => {
            setMore(true);
          }}
        >
          {tStaff('menuPage.dish.allergens.more')}
        </TextButton>
      )}
      <ChipGroup
        label={tStaff('menuPage.dish.allergens.diets')}
        data-field="diet"
        hint={
          // Said as soon as it is so, not only on saving: the two taps are far apart.
          conflicts.length === 0 ? null : (
            <div role={wrong ? 'alert' : 'status'} className="flex flex-col gap-1">
              {conflicts.map((conflict) => (
                <FieldError key={conflict.diet} id={`${errorId}-${conflict.diet}`}>
                  {dietConflictText(conflict)}
                </FieldError>
              ))}
            </div>
          )
        }
      >
        {DIET_CODES.map((code) => (
          <Chip
            key={code}
            selected={tags[code]?.status === 'contains'}
            aria-describedby={
              conflicts.some(({ diet }) => diet === code) ? `${errorId}-${code}` : undefined
            }
            onClick={() => {
              onChange(setTag(tags, code, tags[code]?.status === 'contains' ? null : 'contains'));
            }}
          >
            {t(`tags.${code}`)}
          </Chip>
        ))}
      </ChipGroup>
    </SetupSection>
  );
}

function ChoicesSection({
  draft,
  choiceIds,
  currency,
  onChange,
  onDelete,
}: {
  draft: DraftMenu;
  choiceIds: readonly string[];
  currency: string;
  onChange: (choiceIds: readonly string[]) => void;
  onDelete: (choice: DraftChoice, uses: number) => void;
}) {
  const [form, setForm] = useState<{ open: boolean; turn: number; choice: DraftChoice | null }>({
    open: false,
    turn: 0,
    choice: null,
  });
  const edit = (choice: DraftChoice | null) => {
    setForm((last) => ({ open: true, turn: last.turn + 1, choice }));
  };
  const close = () => {
    setForm((last) => ({ ...last, open: false }));
  };
  const attached = choiceIds.flatMap(
    (id) => draft.choices.find((choice) => choice.id === id) ?? [],
  );
  const others = draft.choices.filter((choice) => !choiceIds.includes(choice.id));
  const full = choiceIds.length >= MAX_CHOICES_PER_DISH;
  const editing = form.choice;
  return (
    <SetupSection
      title={tStaff('menuPage.dish.choices.title')}
      body={tStaff('menuPage.dish.choices.body')}
    >
      {attached.length === 0 ? null : (
        <ul className="-my-2 flex flex-col divide-y divide-line">
          {attached.map((choice, index) => {
            const names = { choice: choice.name };
            const hint = groupHint(choice);
            return (
              <li key={choice.id} className="flex items-center gap-1 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="text-body font-medium wrap-anywhere text-ink">{choice.name}</p>
                  <p className="line-clamp-2 text-small text-muted">
                    {[hint, choice.options.map((option) => option.name).join(', ')]
                      .filter(Boolean)
                      .join(': ')}
                  </p>
                </div>
                {index === 0 ? null : (
                  <IconButton
                    label={tStaff('menuPage.dish.choices.up', names)}
                    icon={<ArrowUp />}
                    variant="quiet"
                    onClick={() => {
                      const next = [...choiceIds];
                      const at = next.indexOf(choice.id);
                      next.splice(at, 1);
                      next.splice(at - 1, 0, choice.id);
                      onChange(next);
                    }}
                  />
                )}
                <TextButton
                  size="touch"
                  className="px-2"
                  aria-label={tStaff('menuPage.dish.choices.editNamed', names)}
                  onClick={() => {
                    edit(choice);
                  }}
                >
                  {tStaff('menuPage.dish.choices.edit')}
                </TextButton>
                <IconButton
                  label={tStaff('menuPage.dish.choices.removeNamed', names)}
                  icon={<X />}
                  variant="quiet"
                  className="-mr-2"
                  onClick={() => {
                    onChange(choiceIds.filter((each) => each !== choice.id));
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      {full ? null : (
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end">
          {others.length === 0 ? null : (
            <SelectInput
              label={tStaff('menuPage.dish.choices.use')}
              className="flex w-full flex-col gap-1.5 sm:max-w-72"
              value=""
              onChange={(event) => {
                if (event.target.value !== '') onChange([...choiceIds, event.target.value]);
              }}
            >
              <option value="">{tStaff('menuPage.dish.choices.usePick')}</option>
              {others.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name}
                </option>
              ))}
            </SelectInput>
          )}
          <Button
            variant="secondary"
            leadingIcon={<Plus className="size-5" />}
            onClick={() => {
              edit(null);
            }}
          >
            {tStaff('menuPage.dish.choices.add')}
          </Button>
        </div>
      )}
      <ChoiceFormModal
        key={form.turn}
        open={form.open}
        menuId={draft.id}
        choice={editing}
        uses={editing === null ? 0 : usesOf(draft, editing.id)}
        currency={currency}
        onClose={close}
        onDone={(choiceId) => {
          close();
          if (!choiceIds.includes(choiceId)) onChange([...choiceIds, choiceId]);
        }}
        onDelete={() => {
          close();
          if (editing !== null) onDelete(editing, usesOf(draft, editing.id));
        }}
      />
    </SetupSection>
  );
}

/** "Sold out today" and back. It acts as soon as it is picked, so it stands apart from the form. */
function AvailabilityCard({
  state,
  onChange,
}: {
  state: DishAvailability;
  onChange: (state: DishAvailability) => void;
}) {
  return (
    <Card padding="none" className="p-4 sm:p-5 lg:col-start-2">
      <SelectInput
        label={tStaff('menuPage.dish.now.title')}
        hint={tStaff('menuPage.dish.now.body')}
        value={state}
        onChange={(event) => {
          const picked = DISH_AVAILABILITIES.find((each) => each === event.target.value);
          if (picked !== undefined) onChange(picked);
        }}
      >
        {DISH_AVAILABILITIES.map((each) => (
          <option key={each} value={each}>
            {tStaff(`menuPage.dish.now.${each}`)}
          </option>
        ))}
      </SelectInput>
    </Card>
  );
}

/** The dish as it will look on the menu, in the words guests read, while it is typed. */
function GuestView({
  dishId,
  typed,
  currency,
}: {
  dishId: string;
  typed: TypedDish;
  currency: string;
}) {
  const item = typedAsGuestsSee(dishId, typed);
  const photo = mediaUrl(item.photo_path, 'card');
  return (
    <Card
      asChild
      padding="none"
      className="flex flex-col gap-3 p-4 sm:p-5 lg:sticky lg:top-8 lg:col-start-2"
    >
      <section aria-labelledby={`${dishId}-guests`}>
        <h2 id={`${dishId}-guests`} className="text-small font-semibold text-muted">
          {tStaff('menuPage.dish.guests.title')}
        </h2>
        <div className="flex gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="font-heading text-h3 wrap-anywhere text-ink">
              {item.name === '' ? tStaff('menuPage.dish.guests.noName') : item.name}
            </p>
            {item.description === null ? null : (
              <p className="line-clamp-2 text-small text-muted">{item.description}</p>
            )}
            <DishFactsLine
              price={priceText(priceLabel(item), currency)}
              facts={dishFacts(item, dinerTags(item))}
              state={null}
              className="pt-1"
            />
          </div>
          {photo === null ? null : <PhotoTile src={photo} className="size-20" />}
        </div>
      </section>
    </Card>
  );
}
