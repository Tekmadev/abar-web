import { describe, expect, it } from 'vitest';

import { MAX_SIZES_PER_DISH } from '../menu-limits';
import {
  DraftMenu,
  MenuChangeResult,
  MenuChoiceInput,
  MenuDishInput,
  MenuOrderInput,
  MenuSectionInput,
  OpenMenuResult,
  PublishMenuResult,
  ServingWindowInput,
} from './menu-editor';

const id = (n: number) => `6f9d2f0e-6b1c-4d3e-8f00-${String(n).padStart(12, '0')}`;

const dish = {
  id: id(1),
  section_id: id(2),
  name: '  Spaghetti   al pomodoro ',
  description: ' San Marzano tomatoes,\nbasil. ',
  base_price_cents: 1850,
  badges: ['chef_pick'],
  extras: {},
  variants: [],
  choice_ids: [],
  tags: [{ code: 'gluten', status: 'contains', confirmed: true }],
};
const size = (n: number, isDefault: boolean) => ({
  id: id(100 + n),
  name: `Size ${String(n)}`,
  price_cents: 1000 + n,
  is_default: isDefault,
});

describe('MenuDishInput', () => {
  it('tidies the name, and keeps the line breaks of the description', () => {
    const read = MenuDishInput.parse(dish);
    expect(read.name).toBe('Spaghetti al pomodoro');
    expect(read.description).toBe('San Marzano tomatoes,\nbasil.');
  });

  it('takes a dish with no price yet, and an empty description as none', () => {
    const read = MenuDishInput.parse({ ...dish, base_price_cents: null, description: '  ' });
    expect(read).toMatchObject({ base_price_cents: null, description: null });
  });

  it('takes sizes with one of them the usual one', () => {
    const variants = [size(1, false), size(2, true)];
    expect(MenuDishInput.safeParse({ ...dish, variants }).success).toBe(true);
  });

  it.each([
    ['no name', { name: '   ' }],
    ['a price with parts of a cent', { base_price_cents: 18.5 }],
    ['a price below zero', { base_price_cents: -1 }],
    ['sizes with no usual one', { variants: [size(1, false), size(2, false)] }],
    ['sizes with two usual ones', { variants: [size(1, true), size(2, true)] }],
    ['one size twice', { variants: [size(1, true), size(1, false)] }],
    [
      'too many sizes',
      { variants: Array.from({ length: MAX_SIZES_PER_DISH + 1 }, (_, n) => size(n, n === 0)) },
    ],
    ['a badge twice', { badges: ['new', 'new'] }],
    ['a tag twice', { tags: [dish.tags[0], { ...dish.tags[0], status: 'free_of' }] }],
    ['an allergen nobody knows', { tags: [{ ...dish.tags[0], code: 'moon_dust' }] }],
    ['the same choice twice', { choice_ids: [id(9), id(9)] }],
    ['whether it is available, which is not part of a draft', { is_available: false }],
  ])('refuses %s', (_what, change) => {
    expect(MenuDishInput.safeParse({ ...dish, ...change }).success).toBe(false);
  });
});

describe('MenuChoiceInput', () => {
  const option = (n: number) => ({
    id: id(200 + n),
    name: `Sauce ${String(n)}`,
    price_delta_cents: 0,
    is_default: false,
    is_available: true,
  });
  const choice = {
    id: id(3),
    name: 'Choose a sauce',
    min_select: 1,
    max_select: 1,
    free_quantity: 0,
    options: [option(1), option(2)],
  };

  it('takes a choice, with or without a most', () => {
    expect(MenuChoiceInput.safeParse(choice).success).toBe(true);
    expect(MenuChoiceInput.safeParse({ ...choice, max_select: null }).success).toBe(true);
  });

  it.each([
    ['no options', { options: [], min_select: 0 }],
    ['a least above the most', { min_select: 2, max_select: 1 }],
    ['more to pick than there is', { min_select: 3, max_select: null }],
    ['one option twice', { options: [option(1), option(1)] }],
  ])('refuses %s', (_what, change) => {
    expect(MenuChoiceInput.safeParse({ ...choice, ...change }).success).toBe(false);
  });
});

describe('the smaller inputs', () => {
  it('a section has a name and may have a time it is served', () => {
    const section = { id: id(2), name: 'Antipasti', description: null, availability_id: null };
    expect(MenuSectionInput.safeParse(section).success).toBe(true);
    expect(MenuSectionInput.safeParse({ ...section, name: '' }).success).toBe(false);
    expect(MenuSectionInput.safeParse({ ...section, availability_id: 'lunch' }).success).toBe(
      false,
    );
  });

  it('an order lists each section and each dish once', () => {
    const order = [
      { section_id: id(2), item_ids: [id(1), id(4)] },
      { section_id: id(5), item_ids: [] },
    ];
    expect(MenuOrderInput.safeParse(order).success).toBe(true);
    expect(MenuOrderInput.safeParse([order[0], order[0]]).success).toBe(false);
    expect(
      MenuOrderInput.safeParse([order[0], { section_id: id(5), item_ids: [id(1)] }]).success,
    ).toBe(false);
  });

  it('a serving time may run past midnight, and is never empty', () => {
    const late = { id: id(6), name: 'Late', days: [5, 6], start_time: '22:00', end_time: '02:00' };
    expect(ServingWindowInput.safeParse(late).success).toBe(true);
    expect(ServingWindowInput.safeParse({ ...late, end_time: '22:00' }).success).toBe(false);
    expect(ServingWindowInput.safeParse({ ...late, days: [] }).success).toBe(false);
  });
});

describe('what the functions answer', () => {
  it('a change, an opened draft and a published menu', () => {
    expect(MenuChangeResult.parse({ ok: true })).toEqual({ ok: true });
    expect(MenuChangeResult.safeParse({ ok: false, error: 'boom' }).success).toBe(false);
    expect(OpenMenuResult.parse({ ok: true, menu_id: id(7) })).toEqual({
      ok: true,
      menu_id: id(7),
    });
    expect(PublishMenuResult.parse({ ok: true, menu_id: id(7), version: 2 })).toMatchObject({
      version: 2,
    });
    expect(
      PublishMenuResult.parse({ ok: false, error: 'no_price', item_ids: [id(1)] }),
    ).toMatchObject({ item_ids: [id(1)] });
  });

  it('a draft, with what guests never see', () => {
    const draft = {
      id: id(7),
      restaurant_id: id(8),
      name: 'Dinner',
      live_menu_id: null,
      import_id: null,
      updated_at: '2026-12-20T06:00:00.123456+00:00',
      sections: [
        {
          id: id(2),
          name: 'Pasta',
          description: null,
          availability_id: null,
          items: [
            {
              id: id(1),
              live_item_id: null,
              name: 'Spaghetti',
              description: null,
              base_price_cents: null,
              photo_path: null,
              is_available: true,
              sold_out_until: null,
              badges: [],
              extras: {},
              needs_review: true,
              review_reasons: ['price'],
              ai_confidence: 0.62,
              variants: [],
              choice_ids: [id(3)],
              tags: [
                {
                  code: 'gluten',
                  kind: 'allergen',
                  status: 'contains',
                  source: 'ai',
                  confirmed: false,
                },
              ],
            },
          ],
        },
      ],
      choices: [],
    };
    expect(DraftMenu.parse(draft)).toEqual(draft);
  });
});
