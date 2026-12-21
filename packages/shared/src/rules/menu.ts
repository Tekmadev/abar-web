import type { TagCode, TagStatus } from '../constants';
import type { MenuAvailability, MenuItem, MenuSection, PublishedMenu } from '../schemas/menu';
import { isInWeeklyWindow, type LocalMoment, localMoment } from './time';

/**
 * What a restaurant's page shows of its published menu, on the web and in the app: sections,
 * the state of each item right now, its price label and the tags a diner may see. Pure
 * functions, so the rules are tested without a screen. Ordering rules themselves (prices,
 * modifiers) are in `pricing.ts` and `modifiers.ts`; this file only decides what to show.
 */

/**
 * A tag as a diner sees it.
 *
 * - `diet`: the item is, for example, vegetarian.
 * - `allergen`: what the kitchen says about an allergen (contains, may contain, free of).
 * - `askAbout`: the kitchen says to ask staff about this tag ("Ask staff about Vegan").
 * - `other`: for example spicy.
 * - `askStaff`: some of the item's allergen tags are not confirmed by the restaurant yet.
 */
export type DinerTag =
  | { readonly kind: 'diet'; readonly code: TagCode }
  | {
      readonly kind: 'allergen';
      readonly code: TagCode;
      readonly status: Exclude<TagStatus, 'ask_staff'>;
    }
  | { readonly kind: 'askAbout'; readonly code: TagCode }
  | { readonly kind: 'other'; readonly code: TagCode }
  | { readonly kind: 'askStaff' };

/**
 * The tags to show for an item, warnings first.
 *
 * Safety (CLAUDE.md): an item whose allergens are not all confirmed ("Ask staff") never
 * shows anything that reads as safe. It keeps its warnings ("Contains shellfish") and
 * loses every "free of" and diet tag, since "Gluten-free" or "Vegan" are claims about
 * allergens too.
 */
export function dinerTags(item: MenuItem): DinerTag[] {
  const unconfirmed = item.allergens_unconfirmed;
  const warnings: DinerTag[] = [];
  const others: DinerTag[] = [];

  for (const tag of item.tags) {
    if (tag.status === 'ask_staff') {
      warnings.push({ kind: 'askAbout', code: tag.code });
      continue;
    }
    if (tag.kind === 'allergen') {
      if (tag.status === 'contains' || tag.status === 'may_contain') {
        warnings.push({ kind: 'allergen', code: tag.code, status: tag.status });
      } else if (!unconfirmed) {
        others.push({ kind: 'allergen', code: tag.code, status: tag.status });
      }
    } else if (tag.kind === 'diet') {
      // A diet tag says what the item is; "may contain" or "free of" a diet means nothing.
      if (tag.status === 'contains' && !unconfirmed) others.push({ kind: 'diet', code: tag.code });
    } else if (tag.status === 'contains') {
      others.push({ kind: 'other', code: tag.code });
    }
  }

  return unconfirmed ? [{ kind: 'askStaff' }, ...warnings, ...others] : [...warnings, ...others];
}

/** The price on a menu row, before the diner picks anything. */
export type PriceLabel =
  | { readonly kind: 'fixed'; readonly cents: number }
  | { readonly kind: 'from'; readonly cents: number }
  | { readonly kind: 'none' };

export function priceLabel(item: MenuItem): PriceLabel {
  if (item.variants.length > 0) {
    const prices = item.variants.map((variant) => variant.price_cents);
    const lowest = Math.min(...prices);
    return prices.every((price) => price === lowest)
      ? { kind: 'fixed', cents: lowest }
      : { kind: 'from', cents: lowest };
  }
  return item.base_price_cents === null
    ? { kind: 'none' }
    : { kind: 'fixed', cents: item.base_price_cents };
}

/**
 * Whether an item can be added now.
 *
 * - `available`
 * - `unavailable`: the restaurant switched it off.
 * - `soldOut`: sold out until a time still ahead.
 * - `notServedNow`: its section is outside its hours (brunch at dinner time).
 * - `noPrice`: it has no price to order it at; staff take it.
 */
export type ItemState = 'available' | 'unavailable' | 'soldOut' | 'notServedNow' | 'noPrice';

export function isServing(availability: MenuAvailability | null, moment: LocalMoment): boolean {
  if (availability === null) return true;
  return isInWeeklyWindow(
    moment,
    availability.days,
    availability.start_time,
    availability.end_time,
  );
}

export function itemState(item: MenuItem, serving: boolean, now: Date): ItemState {
  if (!item.is_available) return 'unavailable';
  if (item.sold_out_until !== null && new Date(item.sold_out_until).getTime() > now.getTime()) {
    return 'soldOut';
  }
  if (!serving) return 'notServedNow';
  if (priceLabel(item).kind === 'none') return 'noPrice';
  return 'available';
}

export interface SectionView {
  /**
   * The section id, `popular` for the dishes marked popular, or `ordered_before` for the dishes
   * the guest keeps ordering.
   */
  readonly id: string;
  /** The section's name; empty for `popular` and `ordered_before`, whose names come from the copy. */
  readonly name: string;
  readonly description: string | null;
  readonly availability: MenuAvailability | null;
  readonly serving: boolean;
}

export interface ItemView {
  readonly item: MenuItem;
  readonly sectionId: string;
  readonly state: ItemState;
  readonly price: PriceLabel;
  readonly tags: readonly DinerTag[];
}

export type MenuRow =
  | { readonly type: 'section'; readonly key: string; readonly section: SectionView }
  | {
      readonly type: 'item';
      readonly key: string;
      readonly view: ItemView;
      /** The last dish of its section draws no divider. */
      readonly last: boolean;
    };

export interface MenuModel {
  /** Sections with at least one dish to show, in menu order. */
  readonly sections: readonly SectionView[];
  /** Section headers and dishes, flat, for one list. */
  readonly rows: readonly MenuRow[];
  /** The row of each section header, to scroll to it from the category chips. */
  readonly sectionRow: ReadonlyMap<string, number>;
  /** How many dishes are shown (a dish listed twice counts once). */
  readonly itemCount: number;
}

export const POPULAR_SECTION_ID = 'popular';

/** The app's section of dishes the guest ordered on earlier visits (`get_my_ordered_before`). */
export const ORDERED_BEFORE_SECTION_ID = 'ordered_before';

/** How many dishes the "Ordered before" section shows. */
export const ORDERED_BEFORE_LIMIT = 3;

export interface MenuModelOptions {
  /**
   * The ids of the dishes the guest ordered before, best first (`get_my_ordered_before`). Without
   * a search, the first `ORDERED_BEFORE_LIMIT` still on the menu are listed first, each as its own
   * section shows it, sold out or not served now included.
   */
  readonly orderedBefore?: readonly string[];
}

/** Lowercase, without accents, so "creme" finds "Crème brûlée". */
export function searchText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function matcher(query: string): ((item: MenuItem, section: MenuSection) => boolean) | null {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return (item, section) => {
    const haystack = searchText(`${item.name} ${item.description ?? ''} ${section.name}`);
    return words.every((word) => haystack.includes(word));
  };
}

/**
 * Builds the page's menu at `now`, keeping only dishes that match `query` (every word,
 * in the name, description or section name). Without a query, the dishes the guest ordered
 * before (`options.orderedBefore`), then the dishes marked popular, are also listed first.
 */
export function buildMenuModel(
  menu: PublishedMenu,
  now: Date,
  query = '',
  options: MenuModelOptions = {},
): MenuModel {
  const moment = localMoment(now, menu.timezone);
  const matches = matcher(query);

  const sections: SectionView[] = [];
  const rows: MenuRow[] = [];
  const sectionRow = new Map<string, number>();
  const shown = new Set<string>();

  const addSection = (section: SectionView, views: ItemView[], keyPrefix: string) => {
    if (views.length === 0) return;
    sections.push(section);
    sectionRow.set(section.id, rows.length);
    rows.push({ type: 'section', key: `section:${section.id}`, section });
    views.forEach((view, index) => {
      shown.add(view.item.id);
      rows.push({
        type: 'item',
        key: `${keyPrefix}${view.item.id}`,
        view,
        last: index === views.length - 1,
      });
    });
  };

  const all = menu.menus.flatMap((entry) => entry.sections);
  const viewsOf = (section: MenuSection): ItemView[] => {
    const serving = isServing(section.availability, moment);
    return section.items
      .filter((item) => matches === null || matches(item, section))
      .map((item) => ({
        item,
        sectionId: section.id,
        state: itemState(item, serving, now),
        price: priceLabel(item),
        tags: dinerTags(item),
      }));
  };

  if (matches === null) {
    const byId = new Map(
      all.flatMap((section) => viewsOf(section).map((view) => [view.item.id, view] as const)),
    );
    const orderedBefore = [...new Set(options.orderedBefore ?? [])]
      .flatMap((id) => byId.get(id) ?? [])
      .slice(0, ORDERED_BEFORE_LIMIT);
    addSection(
      {
        id: ORDERED_BEFORE_SECTION_ID,
        name: '',
        description: null,
        availability: null,
        serving: true,
      },
      orderedBefore,
      'ordered:',
    );

    const popular = all.flatMap((section) =>
      viewsOf(section).filter((view) => view.item.badges.includes('popular')),
    );
    addSection(
      { id: POPULAR_SECTION_ID, name: '', description: null, availability: null, serving: true },
      popular,
      'popular:',
    );
  }

  for (const section of all) {
    addSection(
      {
        id: section.id,
        name: section.name,
        description: section.description,
        availability: section.availability,
        serving: isServing(section.availability, moment),
      },
      viewsOf(section),
      '',
    );
  }

  return { sections, rows, sectionRow, itemCount: shown.size };
}

/** The dish with `itemId` and the section it is listed in, or undefined. */
export function findItem(
  menu: PublishedMenu,
  itemId: string,
): { item: MenuItem; section: MenuSection } | undefined {
  for (const entry of menu.menus) {
    for (const section of entry.sections) {
      const item = section.items.find((candidate) => candidate.id === itemId);
      if (item !== undefined) return { item, section };
    }
  }
  return undefined;
}
