import type { ImportedDish, ImportedMenu, MenuImportResult } from '@tekmadev/abar-shared/schemas';

import type { SampleChoice, SampleDish, SampleMenu } from './menus';

/**
 * Compares what was read from a sample with what it prints, and says whether the import may be
 * used (build plan W3): 95% of the dishes with the right name and price, every doubtful one marked
 * for the owner, and never a diet or "free of" that the menu does not print.
 */

export const MIN_RIGHT = 0.95;
/** Dishes with a wrong price that nothing asks the owner to look at. */
const MAX_SILENT = 0.01;
const MAX_INVENTED = 0.02;
const MIN_CHOICES = 0.9;

export interface Grade {
  dishes: number;
  /** Right name and right prices. */
  right: number;
  inSection: number;
  choices: { expected: number; right: number };
  missing: string[];
  /** Not on the menu. */
  invented: string[];
  /** A wrong price, and whether the owner is asked to look at it. */
  wrongPrice: { name: string; marked: boolean }[];
  /** What could hurt a guest. */
  unsafe: string[];
  /** Asked to look at, though it was right. */
  marked: number;
}

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/gi, 'oe')
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const prices = (dish: ImportedDish) =>
  dish.variants.length > 0
    ? dish.variants.map(({ price_cents }) => price_cents)
    : [dish.base_price_cents];
const printed = (dish: SampleDish) =>
  dish.sizes === undefined ? [dish.price ?? null] : dish.sizes.map(([, cents]) => cents);
const sameList = (a: readonly unknown[], b: readonly unknown[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function gradeTags(dish: ImportedDish, sample: SampleDish): string[] {
  const problems: string[] = [];
  const has = (code: string) => dish.tags.find((tag) => tag.code === code)?.status;
  for (const { code, status } of dish.tags) {
    const isDiet = ['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'halal', 'kosher'].includes(
      code,
    );
    if (isDiet && !(sample.diets ?? []).some((diet) => diet === code)) {
      // Vegan food is vegetarian: saying both is no mistake.
      if (code === 'vegetarian' && sample.diets?.includes('vegan') === true) continue;
      problems.push(`${sample.name} says ${code}, the menu does not`);
    }
    if (
      status === 'free_of' &&
      !(code === 'gluten' && sample.diets?.includes('gluten_free') === true)
    ) {
      problems.push(`${sample.name} says free of ${code}, the menu does not`);
    }
  }
  for (const code of sample.contains ?? []) {
    if (has(code) !== 'contains')
      problems.push(`${sample.name} lost ${code}, which the menu prints`);
  }
  return problems;
}

/** How many of a choice's options the dish has, with what they add. */
function gradeChoice(choice: SampleChoice, dish: ImportedDish, menu: ImportedMenu): number {
  const offered = menu.choices
    .filter(({ id }) => dish.choice_ids.includes(id))
    .flatMap(({ options }) => options);
  return choice.options.filter(([name, cents]) =>
    offered.some(
      (option) => plain(option.name).includes(plain(name)) && option.price_delta_cents === cents,
    ),
  ).length;
}

export function grade(sample: SampleMenu, result: MenuImportResult | null): Grade {
  const total: Grade = {
    dishes: 0,
    right: 0,
    inSection: 0,
    choices: { expected: 0, right: 0 },
    missing: [],
    invented: [],
    wrongPrice: [],
    unsafe: [],
    marked: 0,
  };
  const matched = new Set<string>();
  for (const [index, expected] of sample.menus.entries()) {
    const menu =
      sample.menus.length === 1
        ? result?.menus[0]
        : (result?.menus.find(({ name }) => plain(name).includes(plain(expected.name))) ??
          result?.menus[index]);
    const read = (menu?.sections ?? []).flatMap((section) =>
      section.items.map((dish) => ({ dish, section: section.name })),
    );
    for (const section of expected.sections) {
      for (const dish of section.dishes) {
        total.dishes += 1;
        const named = read.filter(
          (one) => plain(one.dish.name) === plain(dish.name) && !matched.has(one.dish.id),
        );
        const found =
          named.find((one) => plain(one.section) === plain(section.name)) ?? named.at(0);
        if (found === undefined || menu === undefined) {
          total.missing.push(dish.name);
          continue;
        }
        matched.add(found.dish.id);
        if (plain(found.section) === plain(section.name)) total.inSection += 1;
        const isMarked = found.dish.review_reasons.length > 0;
        const price = sameList(prices(found.dish), printed(dish));
        if (price) total.right += 1;
        else total.wrongPrice.push({ name: dish.name, marked: isMarked });
        // A price the menu leaves open is the owner's to fill in.
        if (price && dish.price === null && !found.dish.review_reasons.includes('price')) {
          total.wrongPrice.push({ name: dish.name, marked: false });
        }
        if (price && isMarked && dish.price !== null) total.marked += 1;
        total.unsafe.push(...gradeTags(found.dish, dish));
        for (const choice of [...(dish.choices ?? []), ...(section.choicesForAll ?? [])]) {
          total.choices.expected += choice.options.length;
          total.choices.right += gradeChoice(choice, found.dish, menu);
        }
      }
    }
  }
  for (const menu of result?.menus ?? []) {
    for (const { items } of menu.sections) {
      for (const { id, name } of items) if (!matched.has(id)) total.invented.push(name);
    }
  }
  return total;
}

/** Why the import must not be used yet; empty when it may. */
export function verdict(grades: readonly Grade[]): string[] {
  const sum = (count: (one: Grade) => number) => grades.reduce((all, one) => all + count(one), 0);
  const dishes = sum((one) => one.dishes);
  const silent = sum((one) => one.wrongPrice.filter(({ marked }) => !marked).length);
  const choices = sum((one) => one.choices.expected);
  return [
    ...(dishes === 0 ? ['nothing was read'] : []),
    ...(sum((one) => one.unsafe.length) > 0 ? ['a diet or an allergen is wrong'] : []),
    ...(sum((one) => one.right) < MIN_RIGHT * dishes
      ? ['fewer than 95% of the dishes have the right name and price']
      : []),
    ...(silent > MAX_SILENT * dishes ? ['wrong prices that the owner is not asked to check'] : []),
    ...(sum((one) => one.invented.length) > MAX_INVENTED * dishes
      ? ['dishes that are not on the menu']
      : []),
    ...(sum((one) => one.choices.right) < MIN_CHOICES * choices
      ? ['fewer than 90% of the options are right']
      : []),
  ];
}
