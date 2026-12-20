import {
  ALLERGEN_CODES,
  type AllergenCode,
  DIET_CODES,
  type DietCode,
  type ItemBadge,
  MAX_PRICE_CENTS,
  MAX_PRICE_DELTA_CENTS,
  type TagCode,
  tagKind,
  type TagStatus,
} from '@tekmadev/abar-shared/constants';
import { MAX_OPTIONS_PER_CHOICE, type ReviewReason } from '@tekmadev/abar-shared/menu-limits';
import type {
  DishAvailability,
  DraftChoice,
  DraftDish,
  DraftMenu,
  MenuChangeError,
  MenuChoiceInput,
  MenuDishInput,
  MenuItem,
  MenuModifierGroup,
  OpenMenuError,
  PublishMenuResult,
  ServingWindow,
  ServingWindowInput,
} from '@tekmadev/abar-shared/schemas';

import { moneyCents } from '@/lib/money';

/**
 * The menu editor (C2) apart from the screen: what an owner types as what is saved, what is
 * missing or wrong, the order of the menu, and what stands between a draft and publishing it. The
 * server checks everything again.
 */

// ---------------------------------------------------------------------------------------------
// What the server answers
// ---------------------------------------------------------------------------------------------

type NotDone = 'signed_out' | 'unavailable';
export type MenuProblem = MenuChangeError | 'invalid' | 'name_taken' | NotDone;

export type MenuActionResult =
  { ok: true } | { ok: false; error: MenuChangeError | 'invalid' | NotDone };
export type OpenMenuActionResult =
  { ok: true; menu_id: string } | { ok: false; error: OpenMenuError | 'invalid' | NotDone };
export type PublishActionResult = PublishMenuResult | { ok: false; error: NotDone };
export type UploadPhotoResult =
  | { ok: true; photoPath: string }
  | { ok: false; error: 'not_an_image' | 'too_small' | 'not_found' | NotDone };

/** The network failing is an answer like any other. */
export async function menuAnswer<T>(
  action: Promise<T>,
): Promise<T | { ok: false; error: 'unavailable' }> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

// ---------------------------------------------------------------------------------------------
// A dish
// ---------------------------------------------------------------------------------------------

export interface TypedSize {
  readonly id: string;
  readonly name: string;
  readonly price: string;
}
export interface TypedTag {
  readonly status: TagStatus;
  readonly confirmed: boolean;
}
export type TypedTags = Readonly<Partial<Record<TagCode, TypedTag>>>;
/** The badges an owner picks one by one; how spicy a dish is has its own field. */
export const HIGHLIGHT_BADGES = ['popular', 'chef_pick', 'new'] as const satisfies ItemBadge[];
export type HighlightBadge = (typeof HIGHLIGHT_BADGES)[number];
export const SPICE_LEVELS = [1, 2, 3] as const;
export type Spice = 0 | (typeof SPICE_LEVELS)[number];

/** A dish as its form holds it. */
export interface TypedDish {
  readonly sectionId: string;
  /** Where its photo is stored. A new photo is stored at once, and on the dish once it is saved. */
  readonly photoPath: string | null;
  readonly name: string;
  readonly description: string;
  readonly price: string;
  readonly hasSizes: boolean;
  readonly sizes: readonly TypedSize[];
  /** The id of the size picked when a guest opens the dish. */
  readonly usualSize: string | null;
  readonly choiceIds: readonly string[];
  readonly tags: TypedTags;
  readonly badges: readonly HighlightBadge[];
  readonly spice: Spice;
  readonly portion: string;
  readonly calories: string;
  readonly pairing: string;
  readonly notes: string;
}

/** "18.50" for 1850, "18" for 1800, empty for none: an amount as someone would type it. */
export const typedMoney = (cents: number | null) =>
  cents === null ? '' : (cents / 100).toFixed(2).replace(/\.00$/, '');

const spiceOf = (dish: DraftDish): Spice =>
  SPICE_LEVELS.find((level) => dish.badges.includes(`spicy_level_${level}`)) ??
  (dish.tags.some(({ code, status }) => code === 'spicy' && status === 'contains') ? 2 : 0);

/** The form of a dish, or an empty one for a section. */
export function typedDish(dish: DraftDish | null, sectionId: string): TypedDish {
  return {
    sectionId,
    photoPath: dish?.photo_path ?? null,
    name: dish?.name ?? '',
    description: dish?.description ?? '',
    price: typedMoney(dish?.base_price_cents ?? null),
    hasSizes: (dish?.variants.length ?? 0) > 0,
    sizes: (dish?.variants ?? []).map(({ id, name, price_cents }) => ({
      id,
      name,
      price: typedMoney(price_cents),
    })),
    usualSize: dish?.variants.find((size) => size.is_default)?.id ?? null,
    choiceIds: dish?.choice_ids ?? [],
    tags: Object.fromEntries(
      (dish?.tags ?? []).map(({ code, status, confirmed }) => [code, { status, confirmed }]),
    ),
    badges: HIGHLIGHT_BADGES.filter((badge) => dish?.badges.includes(badge)),
    spice: dish === null ? 0 : spiceOf(dish),
    portion: dish?.extras.portion ?? '',
    calories: dish?.extras.calories === undefined ? '' : String(dish.extras.calories),
    pairing: dish?.extras.pairing ?? '',
    notes: (dish?.extras.notes ?? []).join('\n'),
  };
}

/** Says something about an ingredient or a diet, or takes it back (`status` null). */
export function setTag(tags: TypedTags, code: TagCode, status: TagStatus | null): TypedTags {
  const rest = Object.fromEntries(Object.entries(tags).filter(([each]) => each !== code));
  return status === null ? rest : { ...rest, [code]: { status, confirmed: true } };
}

/** The owner agrees with everything the AI read from their menu. */
export const confirmTags = (tags: TypedTags): TypedTags =>
  Object.fromEntries(
    Object.entries(tags).map(([code, { status }]) => [code, { status, confirmed: true }]),
  );

export const hasUnconfirmed = (tags: TypedTags) =>
  Object.values(tags).some(({ confirmed }) => !confirmed);

export const tagsWith = <Code extends TagCode>(
  tags: TypedTags,
  codes: readonly Code[],
  status: TagStatus,
): Code[] => codes.filter((code) => tags[code]?.status === status);

/**
 * What a diet says is not in a dish, as the menu chat reads it (`DIET_EXCLUDES` in
 * supabase/functions/menu-chat/menu.ts).
 */
const DIET_EXCLUDES: Record<DietCode, readonly AllergenCode[]> = {
  vegetarian: ['fish', 'shellfish'],
  vegan: ['dairy', 'egg', 'fish', 'shellfish'],
  gluten_free: ['gluten', 'wheat'],
  dairy_free: ['dairy'],
  halal: [],
  kosher: ['shellfish'],
};

/** A diet a dish cannot be good for, because of what it contains. */
export interface DietConflict {
  readonly diet: DietCode;
  readonly allergens: readonly AllergenCode[];
}
export function dietConflicts(tags: TypedTags): DietConflict[] {
  return tagsWith(tags, DIET_CODES, 'contains').flatMap((diet) => {
    const allergens = tagsWith(tags, DIET_EXCLUDES[diet], 'contains');
    return allergens.length === 0 ? [] : [{ diet, allergens }];
  });
}

/** A field of the dish's form that needs another look. */
export type DishField = 'name' | 'price' | 'sizes' | 'sizesCount' | 'diet' | 'calories' | 'notes';

const MAX_CALORIES = 10_000;
const MAX_NOTES = 5;
const MAX_NOTE_LENGTH = 200;

/** A price as it is saved: null while there is none, `wrong` when it is too high. */
function priceOf(typed: string): number | null | 'wrong' {
  const cents = moneyCents(typed);
  return cents !== null && cents > MAX_PRICE_CENTS ? 'wrong' : cents;
}

export const isPrice = (typed: string): boolean => typeof priceOf(typed) === 'number';

const linesOf = (typed: string) =>
  typed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** The form as what is saved, with everything wrong in it, in the form's order. */
export function checkDish(
  id: string,
  typed: TypedDish,
): { dish: MenuDishInput; problems: DishField[] } {
  const problems: DishField[] = [];
  const name = typed.name.replace(/\s+/g, ' ').trim();
  if (name === '') problems.push('name');

  const price = priceOf(typed.price);
  if (!typed.hasSizes && price === 'wrong') problems.push('price');
  // A row left completely empty was never meant as a size.
  const sizes = typed.sizes
    .map((size) => ({ ...size, name: size.name.trim(), cents: priceOf(size.price) }))
    .filter((size) => size.name !== '' || size.cents !== null);
  if (typed.hasSizes) {
    if (sizes.length === 0) problems.push('sizesCount');
    else if (sizes.some(({ name, cents }) => name === '' || typeof cents !== 'number')) {
      problems.push('sizes');
    }
  }
  if (dietConflicts(typed.tags).length > 0) problems.push('diet');
  const calories = typed.calories.trim() === '' ? undefined : Number(typed.calories);
  if (calories !== undefined && calories > MAX_CALORIES) problems.push('calories');
  const notes = linesOf(typed.notes);
  if (notes.length > MAX_NOTES || notes.some((note) => note.length > MAX_NOTE_LENGTH)) {
    problems.push('notes');
  }

  const usual = sizes.find((size) => size.id === typed.usualSize) ?? sizes[0];
  // A spicy dish says so as a tag too, which is what guests filter and ask by.
  const tags = setTag(typed.tags, 'spicy', typed.spice === 0 ? null : 'contains');
  const portion = typed.portion.trim();
  const pairing = typed.pairing.trim();
  return {
    dish: {
      id,
      section_id: typed.sectionId,
      name,
      description: typed.description.trim() === '' ? null : typed.description.trim(),
      base_price_cents: typed.hasSizes || price === 'wrong' ? null : price,
      badges: [
        ...typed.badges,
        ...(typed.spice === 0 ? [] : [`spicy_level_${typed.spice}` as const]),
      ],
      extras: {
        ...(portion === '' ? {} : { portion }),
        ...(pairing === '' ? {} : { pairing }),
        ...(calories === undefined ? {} : { calories }),
        ...(notes.length === 0 ? {} : { notes }),
      },
      variants: typed.hasSizes
        ? sizes.map(({ id: sizeId, name: size, cents }) => ({
            id: sizeId,
            name: size,
            price_cents: typeof cents === 'number' ? cents : 0,
            is_default: sizeId === usual?.id,
          }))
        : [],
      choice_ids: [...typed.choiceIds],
      tags: (Object.entries(tags) as [TagCode, TypedTag][]).map(([code, tag]) => ({
        code,
        ...tag,
      })),
    },
    problems,
  };
}

/**
 * A dish of a draft in the shape guests get it, with the rules they get it by (docs/DATA_MODEL.md,
 * `allergens_unconfirmed`), so the editor shows it in the same words.
 */
export function asGuestsSee(dish: DraftDish, choices: readonly DraftChoice[] = []): MenuItem {
  return {
    id: dish.id,
    name: dish.name,
    description: dish.description,
    base_price_cents: dish.base_price_cents,
    photo_path: dish.photo_path,
    is_available: dish.is_available,
    sold_out_until: dish.sold_out_until,
    badges: dish.badges,
    extras: dish.extras,
    variants: dish.variants,
    modifier_groups: choicesOf(dish.choice_ids, choices),
    tags: dish.tags
      .filter((tag) => tag.confirmed)
      .map(({ code, kind, status }) => ({ code, kind, status })),
    allergens_unconfirmed: dish.tags.some((tag) => tag.kind === 'allergen' && !tag.confirmed),
  };
}

const choicesOf = (ids: readonly string[], choices: readonly DraftChoice[]): MenuModifierGroup[] =>
  ids.flatMap((id) => choices.find((choice) => choice.id === id) ?? []);

/** The form as guests would see the dish once it is saved and published. */
export function typedAsGuestsSee(id: string, typed: TypedDish): MenuItem {
  const { dish } = checkDish(id, typed);
  return asGuestsSee({
    ...dish,
    live_item_id: null,
    photo_path: typed.photoPath,
    is_available: true,
    sold_out_until: null,
    needs_review: false,
    review_reasons: [],
    ai_confidence: null,
    tags: dish.tags.map((tag) => ({ ...tag, kind: tagKind(tag.code), source: 'owner' })),
  });
}

/** What the kitchen says about a dish right now: guests see it at once, published or not. */
export function availabilityOf(
  dish: Pick<DraftDish, 'is_available' | 'sold_out_until'>,
  now: Date,
): DishAvailability {
  if (!dish.is_available) return 'unavailable';
  const until = dish.sold_out_until;
  return until !== null && new Date(until).getTime() > now.getTime()
    ? 'sold_out_today'
    : 'available';
}

/** Whether anything in a form differs from what it started with. */
export const isChanged = <T>(typed: T, from: T) => JSON.stringify(typed) !== JSON.stringify(from);

// ---------------------------------------------------------------------------------------------
// When a section is served ("Lunch")
// ---------------------------------------------------------------------------------------------

export interface TypedTime {
  readonly id: string;
  readonly name: string;
  readonly days: readonly number[];
  /** "11:00", as the browser's time field gives it; empty for none. */
  readonly start: string;
  readonly end: string;
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
/** "11:00" from the database's "11:00:00". */
const clock = (time: string) => time.slice(0, 5);

export const typedTime = (window: ServingWindow): TypedTime => ({
  id: window.id,
  name: window.name,
  days: window.days,
  start: clock(window.start_time),
  end: clock(window.end_time),
});
export const emptyTime = (id: string): TypedTime => ({
  id,
  name: '',
  days: EVERY_DAY,
  start: '',
  end: '',
});

export type TimeField = 'timeName' | 'days' | 'times';

export function checkTime(typed: TypedTime): { window: ServingWindowInput; problems: TimeField[] } {
  const name = typed.name.replace(/\s+/g, ' ').trim();
  const problems: TimeField[] = [];
  if (name === '') problems.push('timeName');
  if (typed.days.length === 0) problems.push('days');
  if (typed.start === '' || typed.end === '' || typed.start === typed.end) problems.push('times');
  return {
    window: {
      id: typed.id,
      name,
      days: EVERY_DAY.filter((day) => typed.days.includes(day)),
      start_time: typed.start,
      end_time: typed.end,
    },
    problems,
  };
}

// ---------------------------------------------------------------------------------------------
// A choice ("Choose a sauce")
// ---------------------------------------------------------------------------------------------

export interface TypedOption {
  readonly id: string;
  readonly name: string;
  /** What it costs extra, in money; a minus in front takes off. */
  readonly extra: string;
  readonly isDefault: boolean;
  readonly isAvailable: boolean;
}
export const CHOICE_RULES = ['one', 'optionalOne', 'many', 'custom'] as const;
export type ChoiceRule = (typeof CHOICE_RULES)[number];

export interface TypedChoice {
  readonly name: string;
  readonly rule: ChoiceRule;
  /** Only for `custom`. */
  readonly min: string;
  readonly max: string;
  readonly free: string;
  readonly options: readonly TypedOption[];
}

function ruleOf({
  min_select: min,
  max_select: max,
  free_quantity: free,
}: DraftChoice): ChoiceRule {
  if (free > 0) return 'custom';
  if (max === 1) return min === 1 ? 'one' : 'optionalOne';
  return min === 0 && max === null ? 'many' : 'custom';
}

const typedCount = (count: number | null) => (count === null || count === 0 ? '' : String(count));

export function typedChoice(choice: DraftChoice | null, newId: () => string): TypedChoice {
  return {
    name: choice?.name ?? '',
    rule: choice === null ? 'one' : ruleOf(choice),
    min: typedCount(choice?.min_select ?? null),
    max: typedCount(choice?.max_select ?? null),
    free: typedCount(choice?.free_quantity ?? null),
    options: choice?.options.map((option) => ({
      id: option.id,
      name: option.name,
      extra: option.price_delta_cents === 0 ? '' : typedMoney(option.price_delta_cents),
      isDefault: option.is_default,
      isAvailable: option.is_available,
    })) ?? [emptyOption(newId()), emptyOption(newId())],
  };
}

export const emptyOption = (id: string): TypedOption => ({
  id,
  name: '',
  extra: '',
  isDefault: false,
  isAvailable: true,
});

/** An extra price as it is typed: an amount, with a minus in front for one that takes off. */
export const cleanExtra = (typed: string, clean: (text: string) => string) =>
  `${/^\s*[-−]/.test(typed) ? '-' : ''}${clean(typed)}`;

/** The other way round: "-1.50" is 150 cents off, and nothing typed costs nothing extra. */
function extraCents(typed: string): number {
  const cents = moneyCents(typed.replace('-', '')) ?? 0;
  // Never -0, which is not 0 to everything that compares them.
  return typed.startsWith('-') && cents !== 0 ? -cents : cents;
}

export type ChoiceField = 'name' | 'range' | 'options' | 'optionsCount' | 'extra';

export function checkChoice(
  id: string,
  typed: TypedChoice,
): { choice: MenuChoiceInput; problems: ChoiceField[] } {
  const problems: ChoiceField[] = [];
  const name = typed.name.replace(/\s+/g, ' ').trim();
  if (name === '') problems.push('name');

  const options = typed.options
    .map((option) => ({
      id: option.id,
      name: option.name.trim(),
      price_delta_cents: extraCents(option.extra),
      is_default: option.isDefault,
      is_available: option.isAvailable,
    }))
    .filter((option) => option.name !== '' || option.price_delta_cents !== 0);

  const custom = typed.rule === 'custom';
  const min = custom ? Number(typed.min) : typed.rule === 'one' ? 1 : 0;
  const max = custom
    ? typed.max === '' || Number(typed.max) === 0
      ? null
      : Number(typed.max)
    : typed.rule === 'many'
      ? null
      : 1;
  if (
    (max !== null && min > max) ||
    min > options.length ||
    Math.max(min, max ?? 0, Number(typed.free)) > MAX_OPTIONS_PER_CHOICE
  ) {
    // Without options that is what to say first.
    if (options.length > 0) problems.push('range');
  }
  if (options.length === 0) problems.push('optionsCount');
  else if (options.some((option) => option.name === '')) problems.push('options');
  if (options.some(({ price_delta_cents: extra }) => Math.abs(extra) > MAX_PRICE_DELTA_CENTS)) {
    problems.push('extra');
  }
  return {
    choice: {
      id,
      name,
      min_select: min,
      max_select: max,
      free_quantity: custom ? Number(typed.free) : 0,
      options,
    },
    problems,
  };
}

// ---------------------------------------------------------------------------------------------
// The whole menu
// ---------------------------------------------------------------------------------------------

export const dishesOf = (draft: DraftMenu): DraftDish[] =>
  draft.sections.flatMap((section) => section.items);

/** On how many dishes a choice is. */
export const usesOf = (draft: DraftMenu, choiceId: string) =>
  dishesOf(draft).filter((dish) => dish.choice_ids.includes(choiceId)).length;

const hasNoPrice = (dish: DraftDish) =>
  dish.base_price_cents === null && dish.variants.length === 0;

/** Why a dish stops its menu from being published, if it does. */
export function dishProblem(dish: DraftDish): 'noPrice' | 'needsReview' | null {
  if (hasNoPrice(dish)) return 'noPrice';
  return dish.needs_review ? 'needsReview' : null;
}

// Dishes read from a file that their owner still has to look at (docs/AI.md, "Menu import").

export type ReviewQuestion = ReviewReason | 'noPrice' | 'anything';

/** What the owner is asked about a dish. A missing price comes first: it has to be typed. */
export function reviewQuestions(dish: DraftDish): ReviewQuestion[] {
  const missing = hasNoPrice(dish);
  const asked: ReviewQuestion[] = dish.needs_review
    ? dish.review_reasons.filter((reason) => !(missing && reason === 'price'))
    : [];
  if (missing) asked.unshift('noPrice');
  return asked.length === 0 && dish.needs_review ? ['anything'] : asked;
}

/**
 * How a dish is put right from the list: by its price, by agreeing with it as it is, or only on its
 * own page, because a diet it is marked with does not go with what it contains.
 */
export function reviewBy(dish: DraftDish): 'price' | 'agree' | 'page' {
  if (dietConflicts(typedDish(dish, '').tags).length > 0) return 'page';
  const asksPrice = hasNoPrice(dish) || dish.review_reasons.includes('price');
  return asksPrice && dish.variants.length === 0 ? 'price' : 'agree';
}

/** The draft once the owner agreed with dishes, by id: at the price given, or at the one they have. */
export const withAgreed = (
  draft: DraftMenu,
  agreed: Readonly<Record<string, number | null>>,
): DraftMenu => ({
  ...draft,
  sections: draft.sections.map((section) => ({
    ...section,
    items: section.items.map((dish) => {
      const price = agreed[dish.id];
      return price === undefined
        ? dish
        : { ...dish, needs_review: false, base_price_cents: price ?? dish.base_price_cents };
    }),
  })),
});

/** Nothing said about allergens: fine for a soda, worth a second look for a pasta. */
export const saysNothingOfAllergens = (dish: DraftDish) =>
  !dish.tags.some(({ code }) => (ALLERGEN_CODES as readonly string[]).includes(code));

/** What stands between a draft and publishing it (`publish_menu()` decides). */
export function publishBlocks(draft: DraftMenu) {
  const dishes = dishesOf(draft);
  return {
    empty: dishes.length === 0,
    noPrice: dishes.filter((dish) => dishProblem(dish) === 'noPrice'),
    needsReview: dishes.filter((dish) => dishProblem(dish) === 'needsReview'),
  };
}

/** Whether a typed search finds a dish: every word somewhere in its name or description. */
export function matchesSearch(dish: DraftDish, query: string): boolean {
  const plain = (text: string) =>
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const text = plain(`${dish.name} ${dish.description ?? ''}`);
  return plain(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The order of a menu: its sections, and the dishes in each. */
export type MenuOrder = readonly { readonly id: string; readonly dishIds: readonly string[] }[];

export const orderOf = (draft: DraftMenu): MenuOrder =>
  draft.sections.map((section) => ({
    id: section.id,
    dishIds: section.items.map((dish) => dish.id),
  }));

function swap<T>(list: readonly T[], at: number, to: number): T[] {
  const next = [...list];
  const [moved] = next.splice(at, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

/** One place up (-1) or down (1). At either end, nothing changes. */
export function moveSection(order: MenuOrder, sectionId: string, by: -1 | 1): MenuOrder {
  const at = order.findIndex((section) => section.id === sectionId);
  const to = at + by;
  return at === -1 || to < 0 || to >= order.length ? order : swap(order, at, to);
}

/** One place up or down; past the end of its section, a dish goes on into the next one. */
export function moveDish(order: MenuOrder, dishId: string, by: -1 | 1): MenuOrder {
  const at = order.findIndex((section) => section.dishIds.includes(dishId));
  const section = order[at];
  if (section === undefined) return order;
  const from = section.dishIds.indexOf(dishId);
  const to = from + by;
  if (to >= 0 && to < section.dishIds.length) {
    return order.map((each) =>
      each === section ? { ...each, dishIds: swap(each.dishIds, from, to) } : each,
    );
  }
  const next = order[at + by];
  if (next === undefined) return order;
  return order.map((each) => {
    if (each === section) {
      return { ...each, dishIds: each.dishIds.filter((id) => id !== dishId) };
    }
    if (each !== next) return each;
    return { ...each, dishIds: by === 1 ? [dishId, ...each.dishIds] : [...each.dishIds, dishId] };
  });
}

/** Whether the arrow does anything: the first dish of all cannot go up. */
export const canMoveDish = (order: MenuOrder, dishId: string, by: -1 | 1) =>
  moveDish(order, dishId, by) !== order;
