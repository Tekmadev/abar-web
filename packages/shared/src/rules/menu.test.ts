import { describe, expect, it } from 'vitest';

import { PublishedMenu, RestaurantProfile } from '../schemas';
import {
  bellaCasaMenu,
  bellaCasaProfile,
  benedict,
  burrata,
  calamari,
  IDS,
  margherita,
  menuItem,
  pannaCotta,
  tiramisu,
  uuid,
} from './fixtures/menu';
import {
  buildMenuModel,
  dinerTags,
  findItem,
  itemState,
  ORDERED_BEFORE_LIMIT,
  ORDERED_BEFORE_SECTION_ID,
  POPULAR_SECTION_ID,
  priceLabel,
  searchText,
} from './menu';

/** Wednesday 16 December 2026, 7 PM in Toronto. */
const WEDNESDAY_EVENING = new Date('2026-12-17T00:00:00Z');
/** Saturday 19 December 2026, 11 AM in Toronto: brunch is on. */
const SATURDAY_MORNING = new Date('2026-12-19T16:00:00Z');

describe('the test menu', () => {
  it('matches the shared schemas, like a real answer', () => {
    expect(PublishedMenu.safeParse(bellaCasaMenu).success).toBe(true);
    expect(RestaurantProfile.safeParse(bellaCasaProfile).success).toBe(true);
  });
});

describe('dinerTags', () => {
  it('lists warnings first, then what the item is', () => {
    expect(dinerTags(burrata)).toEqual([
      { kind: 'allergen', code: 'dairy', status: 'contains' },
      { kind: 'diet', code: 'vegetarian' },
      { kind: 'allergen', code: 'gluten', status: 'free_of' },
    ]);
  });

  it('never shows anything that reads as safe on an "Ask staff" item', () => {
    // Calamari has "free of gluten" and "dairy-free" tags, but its allergens are not all
    // confirmed: only "Ask staff" and the warning stay.
    expect(dinerTags(calamari)).toEqual([
      { kind: 'askStaff' },
      { kind: 'allergen', code: 'shellfish', status: 'contains' },
    ]);
  });

  it('keeps a confirmed "ask staff about" tag as a warning', () => {
    const item = menuItem({
      id: uuid(900),
      name: 'Pesto',
      tags: [
        { code: 'tree_nut', kind: 'allergen', status: 'ask_staff' },
        { code: 'vegan', kind: 'diet', status: 'ask_staff' },
      ],
    });
    expect(dinerTags(item)).toEqual([
      { kind: 'askAbout', code: 'tree_nut' },
      { kind: 'askAbout', code: 'vegan' },
    ]);
  });

  it('shows "may contain" as a warning and other tags such as spicy', () => {
    const item = menuItem({
      id: uuid(901),
      name: 'Arrabbiata',
      tags: [
        { code: 'spicy', kind: 'other', status: 'contains' },
        { code: 'sesame', kind: 'allergen', status: 'may_contain' },
      ],
    });
    expect(dinerTags(item)).toEqual([
      { kind: 'allergen', code: 'sesame', status: 'may_contain' },
      { kind: 'other', code: 'spicy' },
    ]);
  });

  it('ignores a diet tag that is not a "contains"', () => {
    const item = menuItem({
      id: uuid(902),
      name: 'Bread',
      tags: [{ code: 'vegan', kind: 'diet', status: 'free_of' }],
    });
    expect(dinerTags(item)).toEqual([]);
  });
});

describe('priceLabel', () => {
  it('shows the price of a dish without sizes', () => {
    expect(priceLabel(burrata)).toEqual({ kind: 'fixed', cents: 1600 });
  });

  it('shows "from" the smallest size when sizes cost different amounts', () => {
    expect(priceLabel(margherita)).toEqual({ kind: 'from', cents: 1600 });
  });

  it('shows one price when every size costs the same', () => {
    const item = menuItem({
      id: uuid(903),
      name: 'Soup',
      base_price_cents: null,
      variants: [
        { id: uuid(904), name: 'Tomato', price_cents: 900, is_default: true },
        { id: uuid(905), name: 'Lentil', price_cents: 900, is_default: false },
      ],
    });
    expect(priceLabel(item)).toEqual({ kind: 'fixed', cents: 900 });
  });

  it('has no price when the kitchen set none', () => {
    expect(
      priceLabel(menuItem({ id: uuid(906), name: 'Market fish', base_price_cents: null })),
    ).toEqual({ kind: 'none' });
  });
});

describe('itemState', () => {
  it('reads the kitchen switch, sold-out time, section hours and price', () => {
    expect(itemState(burrata, true, WEDNESDAY_EVENING)).toBe('available');
    expect(itemState(pannaCotta, true, WEDNESDAY_EVENING)).toBe('unavailable');
    expect(itemState(tiramisu, true, WEDNESDAY_EVENING)).toBe('soldOut');
    expect(itemState(benedict, false, WEDNESDAY_EVENING)).toBe('notServedNow');
    expect(
      itemState(
        menuItem({ id: uuid(907), name: 'Market fish', base_price_cents: null }),
        true,
        WEDNESDAY_EVENING,
      ),
    ).toBe('noPrice');
  });

  it('is available again once the sold-out time has passed', () => {
    expect(itemState(tiramisu, true, new Date('2030-01-01T05:00:01Z'))).toBe('available');
  });
});

describe('buildMenuModel', () => {
  it('lists popular dishes first, then every section in menu order', () => {
    const model = buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING);

    expect(model.sections.map((section) => section.id)).toEqual([
      POPULAR_SECTION_ID,
      IDS.starters,
      IDS.pizza,
      IDS.brunch,
      IDS.desserts,
    ]);
    expect(model.rows.map((row) => row.key)).toEqual([
      `section:${POPULAR_SECTION_ID}`,
      `popular:${IDS.burrata}`,
      `section:${IDS.starters}`,
      IDS.burrata,
      IDS.calamari,
      `section:${IDS.pizza}`,
      IDS.margherita,
      IDS.pasta,
      `section:${IDS.brunch}`,
      IDS.benedict,
      `section:${IDS.desserts}`,
      IDS.tiramisu,
      IDS.pannaCotta,
    ]);
    expect(model.sectionRow.get(IDS.starters)).toBe(2);
    // Burrata is listed twice but counts once.
    expect(model.itemCount).toBe(7);
  });

  it('lists the dishes ordered before first, each as its own section shows it, three at most', () => {
    const unknown = uuid(999);
    const model = buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING, '', {
      orderedBefore: [IDS.tiramisu, unknown, IDS.benedict, IDS.tiramisu, IDS.burrata, IDS.pasta],
    });

    expect(model.sections.map((section) => section.id).slice(0, 2)).toEqual([
      ORDERED_BEFORE_SECTION_ID,
      POPULAR_SECTION_ID,
    ]);
    const rows = model.rows.slice(0, ORDERED_BEFORE_LIMIT + 2);
    // A dish taken off the menu is skipped, so the next one shows instead.
    expect(rows.map((row) => row.key)).toEqual([
      `section:${ORDERED_BEFORE_SECTION_ID}`,
      `ordered:${IDS.tiramisu}`,
      `ordered:${IDS.benedict}`,
      `ordered:${IDS.burrata}`,
      `section:${POPULAR_SECTION_ID}`,
    ]);
    // Sold out, and brunch on a Wednesday evening: shown as their own sections show them.
    expect(rows.map((row) => (row.type === 'item' ? row.view.state : row.section.name))).toEqual([
      '',
      'soldOut',
      'notServedNow',
      'available',
      '',
    ]);
    expect(rows.map((row) => row.type === 'item' && row.last)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(model.sectionRow.get(IDS.starters)).toBe(6);
    // Every dish still counts once.
    expect(model.itemCount).toBe(7);
  });

  it('shows no "ordered before" while searching, or when there is nothing to show', () => {
    const sectionsOf = (query: string, orderedBefore: string[]) =>
      buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING, query, { orderedBefore }).sections.map(
        (section) => section.id,
      );

    expect(sectionsOf('burrata', [IDS.burrata])).toEqual([IDS.starters]);
    expect(sectionsOf('', [])).not.toContain(ORDERED_BEFORE_SECTION_ID);
    expect(sectionsOf('', [uuid(999)])).not.toContain(ORDERED_BEFORE_SECTION_ID);
  });

  it('marks the last dish of each section, which draws no divider', () => {
    const model = buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING);
    const lastOf = model.rows.flatMap((row) => (row.type === 'item' && row.last ? [row.key] : []));
    expect(lastOf).toEqual([
      `popular:${IDS.burrata}`,
      IDS.calamari,
      IDS.pasta,
      IDS.benedict,
      IDS.pannaCotta,
    ]);
  });

  it('knows whether a section is served now, in the restaurant time zone', () => {
    const brunchAt = (now: Date) =>
      buildMenuModel(bellaCasaMenu, now).sections.find((section) => section.id === IDS.brunch);

    expect(brunchAt(WEDNESDAY_EVENING)?.serving).toBe(false);
    expect(brunchAt(SATURDAY_MORNING)?.serving).toBe(true);

    const benedictRow = buildMenuModel(bellaCasaMenu, SATURDAY_MORNING).rows.find(
      (row) => row.key === IDS.benedict,
    );
    expect(benedictRow?.type === 'item' && benedictRow.view.state).toBe('available');
  });

  it('finds dishes by every word of the search, in any case and without accents', () => {
    const keys = (query: string) =>
      buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING, query).rows.map((row) => row.key);

    expect(keys('CALAM')).toEqual([`section:${IDS.starters}`, IDS.calamari]);
    expect(keys('cacio  pepe')).toEqual([`section:${IDS.pizza}`, IDS.pasta]);
    // The section name counts: "pizza" lists the whole "Pizza & pasta" section.
    expect(keys('pizza')).toEqual([`section:${IDS.pizza}`, IDS.margherita, IDS.pasta]);
    expect(searchText('Crème Brûlée')).toBe('creme brulee');
  });

  it('shows no section at all when nothing matches', () => {
    const model = buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING, 'sushi');
    expect(model).toMatchObject({ sections: [], rows: [], itemCount: 0 });
  });

  it('treats a search of only spaces as no search', () => {
    expect(buildMenuModel(bellaCasaMenu, WEDNESDAY_EVENING, '   ').itemCount).toBe(7);
  });
});

describe('findItem', () => {
  it('finds a dish and its section by id', () => {
    expect(findItem(bellaCasaMenu, IDS.pasta)?.section.id).toBe(IDS.pizza);
    expect(findItem(bellaCasaMenu, uuid(999))).toBeUndefined();
  });
});
