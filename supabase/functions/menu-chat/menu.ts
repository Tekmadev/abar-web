/**
 * The restaurant's published menu as the chat sees it: what Claude reads, and the facts about each
 * dish that decide what an answer may say about diets and allergens (answer.ts).
 *
 * The facts follow the same rules as `dinerTags` in packages/shared/src/rules/menu.ts, which the web
 * and the app draw from. Edge Functions cannot import that package (it is published to a private
 * registry), so apps/web/lib/chat/menu-facts.test.ts checks that the two agree.
 */

export type Allergen =
  | 'gluten'
  | 'wheat'
  | 'dairy'
  | 'egg'
  | 'peanut'
  | 'tree_nut'
  | 'sesame'
  | 'soy'
  | 'fish'
  | 'shellfish'
  | 'mustard'
  | 'sulphites';
export type Diet = 'vegetarian' | 'vegan' | 'gluten_free' | 'dairy_free' | 'halal' | 'kosher';
export type TagCode = Allergen | Diet | 'spicy';

export const ALLERGENS: readonly Allergen[] = [
  'gluten',
  'wheat',
  'dairy',
  'egg',
  'peanut',
  'tree_nut',
  'sesame',
  'soy',
  'fish',
  'shellfish',
  'mustard',
  'sulphites',
];
export const DIETS: readonly Diet[] = ['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'halal', 'kosher'];

/** What `get_published_menu()` returns, as far as the chat reads it. */
export interface PublishedMenu {
  restaurant_id: string;
  currency: string;
  timezone: string;
  /**
   * The restaurant says its whole menu is halal, and who certified the food if it told. A database
   * from before 20270114090000 has neither key.
   */
  whole_menu_halal?: boolean;
  halal_certified_by?: string | null;
  menus: { name: string; sections: PublishedSection[] }[];
}
export interface PublishedSection {
  id: string;
  name: string;
  description: string | null;
  availability: { name: string; days: number[]; start_time: string; end_time: string } | null;
  items: PublishedItem[];
}
export interface PublishedItem {
  id: string;
  name: string;
  description: string | null;
  base_price_cents: number | null;
  is_available: boolean;
  sold_out_until: string | null;
  badges: string[];
  extras: { pairing?: string; portion?: string; calories?: number; notes?: string[] };
  variants: { name: string; price_cents: number }[];
  modifier_groups: {
    name: string;
    min_select: number;
    max_select: number | null;
    options: { name: string; price_delta_cents: number; is_available: boolean }[];
  }[];
  tags: { code: string; kind: string; status: string }[];
  allergens_unconfirmed: boolean;
}

/** What the restaurant confirmed about a dish. Anything not listed here is unknown, not absent. */
export interface DishFacts {
  /** Some of its allergens are not confirmed: nothing about it may read as safe. */
  askStaff: boolean;
  contains: string[];
  mayContain: string[];
  freeOf: string[];
  diets: string[];
  other: string[];
  /** Tags the kitchen says to ask about. */
  askAbout: string[];
}

export interface Dish {
  /** Short name for Claude ("d12"); ids are long and easy to get wrong. */
  ref: string;
  id: string;
  section: string;
  facts: DishFacts;
  item: PublishedItem;
}

export interface MenuView {
  menu: PublishedMenu;
  dishes: Dish[];
  byRef: Map<string, Dish>;
  byId: Map<string, Dish>;
}

export function dishFacts(item: Pick<PublishedItem, 'tags' | 'allergens_unconfirmed'>): DishFacts {
  const facts: DishFacts = {
    askStaff: item.allergens_unconfirmed,
    contains: [],
    mayContain: [],
    freeOf: [],
    diets: [],
    other: [],
    askAbout: [],
  };
  for (const { code, kind, status } of item.tags) {
    if (status === 'ask_staff') facts.askAbout.push(code);
    else if (kind === 'allergen') {
      if (status === 'contains') facts.contains.push(code);
      else if (status === 'may_contain') facts.mayContain.push(code);
      else if (!facts.askStaff) facts.freeOf.push(code);
    } else if (kind === 'diet') {
      if (status === 'contains' && !facts.askStaff) facts.diets.push(code);
    } else if (status === 'contains') facts.other.push(code);
  }
  return facts;
}

/** Diets about what someone can tolerate, where a trace matters too. */
const STRICT_DIETS: readonly Diet[] = ['gluten_free', 'dairy_free'];
/** What a diet tag says is not in a dish. A dish marked both ways supports neither. */
const DIET_EXCLUDES: Record<Diet, readonly Allergen[]> = {
  vegetarian: ['fish', 'shellfish'],
  vegan: ['dairy', 'egg', 'fish', 'shellfish'],
  gluten_free: ['gluten', 'wheat'],
  dairy_free: ['dairy'],
  halal: [],
  kosher: ['shellfish'],
};

/** Whether the restaurant confirmed that the dish fits the diet. */
export function fitsDiet(facts: DishFacts, diet: Diet): boolean {
  if (facts.askStaff || facts.askAbout.includes(diet)) return false;
  const marked = facts.diets.includes(diet) || (diet === 'vegetarian' && facts.diets.includes('vegan'));
  return marked &&
    !DIET_EXCLUDES[diet].some((code) =>
      facts.contains.includes(code) || (STRICT_DIETS.includes(diet) && facts.mayContain.includes(code))
    );
}

/** Whether the restaurant confirmed that the allergen is not in the dish. */
export function isFreeOf(facts: DishFacts, allergen: Allergen): boolean {
  if (
    facts.askStaff || facts.askAbout.includes(allergen) || facts.contains.includes(allergen) ||
    facts.mayContain.includes(allergen)
  ) {
    return false;
  }
  if (facts.freeOf.includes(allergen)) return true;
  if (allergen === 'gluten') return fitsDiet(facts, 'gluten_free');
  if (allergen === 'dairy') return fitsDiet(facts, 'dairy_free');
  return false;
}

/** What a guest wants or must avoid, as tags. */
export interface Needs {
  diets: Diet[];
  avoid: Allergen[];
}

/** fits: confirmed for every need. conflicts: the menu says it does not. ask: the menu cannot say. */
export type Verdict = 'fits' | 'conflicts' | 'ask';

function lists(facts: DishFacts, allergen: Allergen): boolean {
  return facts.contains.includes(allergen) || facts.mayContain.includes(allergen);
}

export function verdictOf(facts: DishFacts, { diets, avoid }: Needs): Verdict {
  const breaks = (diet: Diet) =>
    DIET_EXCLUDES[diet].some((code) =>
      facts.contains.includes(code) || (STRICT_DIETS.includes(diet) && facts.mayContain.includes(code))
    );
  if (
    diets.some(breaks) ||
    avoid.some((allergen) => lists(facts, allergen) || (allergen === 'gluten' && lists(facts, 'wheat')))
  ) {
    return 'conflicts';
  }
  return diets.every((diet) => fitsDiet(facts, diet)) && avoid.every((allergen) => isFreeOf(facts, allergen))
    ? 'fits'
    : 'ask';
}

/**
 * How a dish stands with what someone needs, on this menu. A restaurant that says its whole menu is
 * halal says it of each dish, except one its kitchen says to ask about. It says nothing about
 * allergens or any other diet: those are judged as always.
 */
export function verdictOnMenu({ menu }: MenuView, { facts }: Dish, needs: Needs): Verdict {
  const said = (diet: Diet) =>
    diet === 'halal' && menu.whole_menu_halal === true && !facts.askAbout.includes(diet);
  return verdictOf(facts, { ...needs, diets: needs.diets.filter((diet) => !said(diet)) });
}

/** Whether a card for the dish shows anything about allergens or diets. */
export function hasDietaryFacts({ facts }: Dish): boolean {
  return facts.askStaff || facts.askAbout.length > 0 || facts.contains.length > 0 ||
    facts.mayContain.length > 0 || facts.freeOf.length > 0 || facts.diets.length > 0;
}

export function buildMenuView(menu: PublishedMenu): MenuView {
  const dishes: Dish[] = [];
  for (const { sections } of menu.menus) {
    for (const section of sections) {
      for (const item of section.items) {
        dishes.push({
          ref: `d${dishes.length + 1}`,
          id: item.id,
          section: section.name,
          facts: dishFacts(item),
          item,
        });
      }
    }
  }
  return {
    menu,
    dishes,
    byRef: new Map(dishes.map((dish) => [dish.ref, dish])),
    byId: new Map(dishes.map((dish) => [dish.id, dish])),
  };
}

const CURRENCY_SIGNS: Record<string, string> = { CAD: '$', USD: '$', AUD: '$', GBP: '£', EUR: '€' };

export function money(cents: number, currency: string): string {
  const sign = CURRENCY_SIGNS[currency] ?? `${currency} `;
  return `${sign}${(cents / 100).toFixed(2)}`;
}

/** Leaves out what is empty, so the menu Claude reads stays short. */
function compact(entries: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(entries).filter(([, value]) =>
      value !== null && value !== undefined && value !== '' && value !== false &&
      !(Array.isArray(value) && value.length === 0)
    ),
  );
}

/** One dish for Claude. Nothing here changes with the time, so the prompt cache keeps the menu. */
export function dishForPrompt(dish: Dish, currency: string): Record<string, unknown> {
  const { item, facts } = dish;
  return compact({
    ref: dish.ref,
    name: item.name,
    about: item.description,
    price: item.variants.length === 0 && item.base_price_cents !== null
      ? money(item.base_price_cents, currency)
      : null,
    sizes: item.variants.map((variant) => `${variant.name} ${money(variant.price_cents, currency)}`),
    choices: item.modifier_groups.map((group) => {
      const options = group.options.filter((option) => option.is_available).map((option) =>
        option.price_delta_cents === 0
          ? option.name
          : `${option.name} (${option.price_delta_cents < 0 ? '-' : '+'}${
            money(Math.abs(option.price_delta_cents), currency)
          })`
      );
      return `${group.name}: ${options.join(', ')}`;
    }),
    badges: item.badges,
    portion: item.extras.portion,
    pairing: item.extras.pairing,
    calories: item.extras.calories,
    notes: item.extras.notes,
    contains: facts.contains,
    may_contain: facts.mayContain,
    confirmed_free_of: facts.freeOf,
    confirmed_diets: facts.diets,
    also: facts.other,
    ask_staff_about: facts.askStaff ? 'its allergens' : facts.askAbout,
  });
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The whole menu for Claude, as JSON. */
export function menuForPrompt(view: MenuView): string {
  const { menu } = view;
  let index = 0;
  return JSON.stringify(
    menu.menus.flatMap(({ sections }) =>
      sections.filter((section) => section.items.length > 0).map((section) =>
        compact({
          section: section.name,
          about: section.description,
          served: section.availability === null
            ? null
            : `${section.availability.days.map((day) => DAY_NAMES[day % 7]).join(', ')}, ` +
              `${section.availability.start_time} to ${section.availability.end_time}`,
          dishes: section.items.map(() => dishForPrompt(view.dishes[index++]!, menu.currency)),
        })
      )
    ),
  );
}

/** The weekday (0 is Sunday) and the minutes since midnight where the restaurant is. */
export function localMoment(now: Date, timezone: string): { day: number; minutes: number; label: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const day = DAY_NAMES.indexOf(value('weekday'));
  return {
    day,
    minutes: Number(value('hour')) * 60 + Number(value('minute')),
    label: `${value('weekday')} ${value('hour')}:${value('minute')}`,
  };
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function isServing(section: PublishedSection, moment: { day: number; minutes: number }): boolean {
  if (section.availability === null) return true;
  const { days, start_time, end_time } = section.availability;
  const start = minutesOf(start_time);
  const end = minutesOf(end_time);
  if (start < end) return days.includes(moment.day) && moment.minutes >= start && moment.minutes < end;
  // Past midnight: the window belongs to the day it starts on.
  return (days.includes(moment.day) && moment.minutes >= start) ||
    (days.includes((moment.day + 6) % 7) && moment.minutes < end);
}

/** Dishes a guest cannot order right now, with why. This changes with the time, unlike the menu. */
export function notAvailableNow(view: MenuView, now: Date): { dish: Dish; why: string }[] {
  const moment = localMoment(now, view.menu.timezone);
  const closed = new Set<string>();
  for (const { sections } of view.menu.menus) {
    for (const section of sections) {
      if (!isServing(section, moment)) section.items.forEach((item) => closed.add(item.id));
    }
  }
  return view.dishes.flatMap((dish) => {
    const { item } = dish;
    if (!item.is_available) return [{ dish, why: 'not available' }];
    if (item.sold_out_until !== null && new Date(item.sold_out_until) > now) {
      return [{ dish, why: 'sold out' }];
    }
    return closed.has(item.id) ? [{ dish, why: 'not served at this time' }] : [];
  });
}
