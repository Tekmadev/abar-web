import { randomUUID } from 'node:crypto';

import { type TagCode } from '@tekmadev/abar-shared';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import {
  MAX_CHOICES_PER_DISH,
  MAX_IMPORTED_MENUS,
  MAX_MENU_CHOICES,
  MAX_MENU_DISHES,
  MAX_MENU_SECTIONS,
  MAX_OPTIONS_PER_CHOICE,
  MAX_SIZES_PER_DISH,
  type ReviewReason,
} from '@tekmadev/abar-shared/menu-limits';
import {
  type ImportedChoice,
  type ImportedDish,
  type ImportedMenu,
  MenuImportResult,
} from '@tekmadev/abar-shared/schemas';

import { type OutlineSection, type ReadChoice, type ReadDish, UNSURE } from './answer';
import { printedExtra, printedPrice } from './price';

/**
 * Turns what was read from the files into draft menus: prices into cents, the same section on two
 * pages or in two files into one, and anything doubtful into a dish the owner has to look at.
 * Nothing that was read is dropped without the owner being told.
 */

export interface ReadSection {
  section: OutlineSection;
  choicesForAll: readonly ReadChoice[];
  dishes: readonly ReadDish[];
  /** It could not be read at all: the owner is told which one it was. */
  failed?: boolean;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const same = (text: string) => tidy(text).normalize('NFKC').toLocaleLowerCase('en');

/** Text that fits, cut between words. */
function fit(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max / 2 ? cut.slice(0, space) : cut).trim();
}

/** A description keeps its line breaks. */
const longText = (text: string) =>
  text
    .split('\n')
    .map(tidy)
    .filter((line) => line !== '')
    .join('\n');

const BADGES = {
  popular: 'popular',
  chef_pick: 'chef_pick',
  new: 'new',
  mild: 'spicy_level_1',
  medium: 'spicy_level_2',
  hot: 'spicy_level_3',
} as const;

/** What a diet rules out. A dish marked with the diet that names one of these needs a look. */
const RULED_OUT: Partial<Record<TagCode, readonly TagCode[]>> = {
  vegetarian: ['fish', 'shellfish'],
  vegan: ['dairy', 'egg', 'fish', 'shellfish'],
  gluten_free: ['gluten', 'wheat'],
  dairy_free: ['dairy'],
  kosher: ['shellfish'],
};

const STRICTNESS = { contains: 2, may_contain: 1, free_of: 0 } as const;

function tagsOf(dish: ReadDish): { tags: ImportedDish['tags']; doubtful: boolean } {
  const tags = new Map<TagCode, keyof typeof STRICTNESS>();
  for (const { code, how, printed } of dish.allergens) {
    // "Free of" keeps a guest with an allergy from asking, so only the menu itself may say it.
    if (how === 'free_of' && !printed) continue;
    const known = tags.get(code);
    if (known === undefined || STRICTNESS[how] > STRICTNESS[known]) tags.set(code, how);
  }
  for (const diet of dish.diets) tags.set(diet, 'contains');
  const doubtful = dish.diets.some((diet) =>
    RULED_OUT[diet]?.some((code) => tags.get(code) === 'contains'),
  );
  return { tags: [...tags].map(([code, status]) => ({ code, status })), doubtful };
}

/** One menu while it is put together. */
class Draft {
  readonly sections: ImportedMenu['sections'] = [];
  readonly choices: ImportedChoice[] = [];
  private readonly choiceIds = new Map<string, string>();
  dishes = 0;
  leftOut = 0;

  constructor(readonly name: string) {}

  /** The id of a choice, made once however many dishes have it. Null when it cannot be one. */
  choice(read: ReadChoice, doubt: () => void): string | null {
    const options: { name: string; price_delta_cents: number }[] = [];
    for (const option of read.options) {
      const name = fit(tidy(option.name), 80);
      const extra = printedExtra(option.extra);
      if (extra === null) doubt();
      if (name === '' || options.some((known) => same(known.name) === same(name))) continue;
      options.push({ name, price_delta_cents: extra ?? 0 });
    }
    if (options.length === 0) return null;
    if (options.length > MAX_OPTIONS_PER_CHOICE) {
      options.length = MAX_OPTIONS_PER_CHOICE;
      doubt();
    }
    const min = Math.min(Math.max(read.at_least, 0), options.length);
    let max = read.at_most <= 0 ? null : Math.min(read.at_most, options.length);
    if (max !== null && max < min) {
      max = min;
      doubt();
    }
    const choice = {
      name: fit(tidy(read.name), 80) || tStaff('menuImport.read.choiceName'),
      min_select: min,
      max_select: max,
      options,
    };
    const key = JSON.stringify(choice);
    const known = this.choiceIds.get(key);
    if (known !== undefined) return known;
    if (this.choices.length >= MAX_MENU_CHOICES) {
      doubt();
      return null;
    }
    const id = randomUUID();
    this.choiceIds.set(key, id);
    this.choices.push({
      ...choice,
      id,
      options: options.map((option) => ({ ...option, id: randomUUID() })),
    });
    return id;
  }

  section(name: string, description: string): ImportedMenu['sections'][number] {
    const known = this.sections.find((section) => same(section.name) === same(name));
    if (known !== undefined) {
      known.description ??= description === '' ? null : description;
      return known;
    }
    // A menu holds so many sections: the dishes of any more stay together in the last one.
    const last = this.sections.at(-1);
    if (last !== undefined && this.sections.length >= MAX_MENU_SECTIONS) return last;
    const section = {
      id: randomUUID(),
      name,
      description: description === '' ? null : description,
      items: [],
    };
    this.sections.push(section);
    return section;
  }
}

function dishOf(read: ReadDish, forAll: readonly ReadChoice[], draft: Draft): ImportedDish | null {
  const reasons = new Set<ReviewReason>(read.unsure);
  const name = tidy(read.name);
  if (name === '' && read.price === '' && read.sizes.length === 0) return null;
  if (name === '' || name.length > 120) reasons.add('name');
  const description = longText(read.description);
  if (description.length > 1000) reasons.add('description');

  let price = printedPrice(read.price);
  let portion = tidy(read.portion);
  const variants: ImportedDish['variants'] = [];
  for (const size of read.sizes) {
    const cents = printedPrice(size.price);
    const sizeName = fit(tidy(size.name), 60);
    const full = variants.length >= MAX_SIZES_PER_DISH;
    if (cents === null || sizeName === '' || full) reasons.add('sizes');
    if (cents === null || full) continue;
    variants.push({
      id: randomUUID(),
      name: sizeName || tStaff('menuImport.read.sizeName', { number: variants.length + 1 }),
      price_cents: cents,
    });
  }
  const [only] = variants;
  if (only !== undefined && variants.length === 1) {
    // One size is a price, and what the size is called says how much there is.
    price ??= only.price_cents;
    if (portion === '') portion = only.name;
    variants.length = 0;
  }
  if (variants.length > 0) price = null;
  else if (price === null || price === 0) reasons.add('price');

  const choiceIds = new Set<string>();
  for (const choice of [...read.choices, ...forAll]) {
    const id = draft.choice(choice, () => reasons.add('choices'));
    if (id !== null) choiceIds.add(id);
  }
  if (choiceIds.size > MAX_CHOICES_PER_DISH) reasons.add('choices');

  const { tags, doubtful } = tagsOf(read);
  if (doubtful) reasons.add('tags');
  if (portion.length > 60) portion = fit(portion, 60);
  const pairing = fit(tidy(read.pairing), 200);
  return {
    id: randomUUID(),
    name: fit(name, 120) || tStaff('menuImport.read.dishName'),
    description: description === '' ? null : fit(description, 1000),
    base_price_cents: price,
    variants,
    choice_ids: [...choiceIds].slice(0, MAX_CHOICES_PER_DISH),
    tags,
    badges: [...new Set(read.marks.map((mark) => BADGES[mark]))],
    extras: { ...(portion === '' ? {} : { portion }), ...(pairing === '' ? {} : { pairing }) },
    ai_confidence: 1,
    review_reasons: [...reasons],
  };
}

const pricesOf = (dish: ImportedDish) => [
  ...(dish.base_price_cents === null ? [] : [dish.base_price_cents]),
  ...dish.variants.map((size) => size.price_cents),
];

/**
 * Prices far from the rest of their section, such as 1450 for a misread 14.50. A bottle beside a
 * glass is not one: a dish counts by its lowest price.
 */
function doubtPrices(items: readonly ImportedDish[]): void {
  const lowest = items.flatMap((dish) => {
    const prices = pricesOf(dish);
    return prices.length === 0 ? [] : [{ dish, cents: Math.min(...prices) }];
  });
  if (lowest.length < 4) return;
  const sorted = lowest.map(({ cents }) => cents).sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)] ?? 0;
  for (const { dish, cents } of lowest) {
    if (cents > middle * 8 || cents * 8 < middle) doubt(dish, 'price');
  }
}

function doubt(dish: ImportedDish, reason: ReviewReason): void {
  if (!dish.review_reasons.includes(reason)) dish.review_reasons.push(reason);
}

/** Adds a dish to its section, unless it is there: photos overlap, and a menu can repeat itself. */
function add(dish: ImportedDish, section: ImportedMenu['sections'][number]): boolean {
  const twin = section.items.find((item) => same(item.name) === same(dish.name));
  if (twin !== undefined) {
    if (pricesOf(twin).join() === pricesOf(dish).join()) {
      twin.description ??= dish.description;
      return false;
    }
    doubt(dish, 'twice');
  }
  section.items.push(dish);
  return true;
}

/** The menus in what was read, or null when there is no dish in it. */
export function toMenus(
  read: readonly ReadSection[],
  readerNotes: readonly string[],
): MenuImportResult | null {
  const drafts: Draft[] = [];
  const unread: string[] = [];
  const short: string[] = [];
  for (const { section, choicesForAll, dishes, failed } of read) {
    const name = fit(tidy(section.name), 80) || tStaff('menuImport.read.sectionName');
    if (failed === true) {
      unread.push(name);
      continue;
    }
    if (dishes.length < section.dishes * 0.8) short.push(name);
    if (dishes.length === 0) continue;
    const menuName = fit(tidy(section.menu), 60);
    // A section without a menu's name is on the menu before it.
    let draft =
      menuName === '' ? drafts.at(-1) : drafts.find((known) => same(known.name) === same(menuName));
    if (draft === undefined) {
      const last = drafts.at(-1);
      draft =
        last !== undefined && drafts.length >= MAX_IMPORTED_MENUS
          ? last
          : new Draft(menuName || tStaff('menuImport.read.menuName'));
      if (draft !== last) drafts.push(draft);
    }
    const into = draft.section(name, fit(longText(section.description), 500));
    for (const readDish of dishes) {
      if (draft.dishes >= MAX_MENU_DISHES) {
        draft.leftOut += 1;
        continue;
      }
      const dish = dishOf(readDish, choicesForAll, draft);
      if (dish !== null && add(dish, into)) draft.dishes += 1;
    }
  }

  const menus = drafts.flatMap((draft) => {
    const sections = draft.sections.filter((section) => section.items.length > 0);
    for (const { items } of sections) {
      doubtPrices(items);
      for (const dish of items) {
        dish.ai_confidence = Math.max(0, 1 - dish.review_reasons.length / UNSURE.length);
        dish.ai_confidence = Math.round(dish.ai_confidence * 100) / 100;
      }
    }
    return sections.length === 0
      ? []
      : [{ id: randomUUID(), name: draft.name, choices: draft.choices, sections }];
  });
  if (menus.length === 0) return null;

  const leftOut = drafts.reduce((sum, draft) => sum + draft.leftOut, 0);
  const names = (list: readonly string[]) =>
    [...new Set(list)].map((name) => `“${name}”`).join(', ');
  const notes = [
    ...(unread.length > 0 ? [tStaff('menuImport.read.unread', { sections: names(unread) })] : []),
    ...(short.length > 0 ? [tStaff('menuImport.read.short', { sections: names(short) })] : []),
    ...(leftOut > 0
      ? [tStaff('menuImport.read.leftOut', { max: MAX_MENU_DISHES, number: leftOut })]
      : []),
    ...readerNotes,
  ];
  return MenuImportResult.parse({
    menus,
    notes: [...new Set(notes.map((note) => fit(tidy(note), 300)))]
      .filter((note) => note !== '')
      .slice(0, 10),
  });
}
