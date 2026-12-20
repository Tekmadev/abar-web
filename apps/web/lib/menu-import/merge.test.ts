import {
  MAX_CHOICES_PER_DISH,
  MAX_IMPORTED_MENUS,
  MAX_MENU_DISHES,
  MAX_MENU_SECTIONS,
  MAX_OPTIONS_PER_CHOICE,
  MAX_SIZES_PER_DISH,
} from '@tekmadev/abar-shared/menu-limits';
import { describe, expect, it } from 'vitest';

import { dish } from '@/test/menu-import-fixture';

import type { ReadDish } from './answer';
import { type ReadSection, toMenus } from './merge';

const section = (
  name: string,
  dishes: ReadDish[],
  over: Partial<ReadSection> & { menu?: string; count?: number; description?: string } = {},
): ReadSection => ({
  section: {
    menu: over.menu ?? '',
    name,
    description: over.description ?? '',
    pages: [1],
    dishes: over.count ?? dishes.length,
  },
  choicesForAll: over.choicesForAll ?? [],
  dishes,
  ...(over.failed === undefined ? {} : { failed: over.failed }),
});

const read = (sections: ReadSection[], notes: string[] = []) => {
  const result = toMenus(sections, notes);
  if (result === null) throw new Error('No menu');
  return result;
};
/** The one dish of a menu that has no other. */
const only = (made: ReadDish, over: Partial<ReadSection> = {}) => {
  const [menu] = read([section('Mains', [made], over)]).menus;
  const item = menu?.sections[0]?.items[0];
  if (menu === undefined || item === undefined) throw new Error('No dish');
  return { item, choices: menu.choices };
};

describe('a dish', () => {
  it('that reads well needs no look', () => {
    const { item } = only(
      dish(' Pad  Thai ', '$17.50', {
        description: 'Rice noodles,  tamarind\n\n and peanuts ',
        marks: ['popular', 'medium', 'popular'],
        portion: 'Serves one',
        pairing: 'A cold lager',
      }),
    );
    expect(item).toMatchObject({
      name: 'Pad Thai',
      description: 'Rice noodles, tamarind\nand peanuts',
      base_price_cents: 1750,
      variants: [],
      badges: ['popular', 'spicy_level_2'],
      extras: { portion: 'Serves one', pairing: 'A cold lager' },
      ai_confidence: 1,
      review_reasons: [],
    });
  });

  it.each([
    ['a price that is not printed', dish('Lobster', 'MP'), 'price'],
    ['a price of nothing', dish('Soup', '0'), 'price'],
    ['no name', dish('', '12'), 'name'],
    ['a name that is too long', dish('Very '.repeat(40), '12'), 'name'],
    [
      'a description that is too long',
      dish('Soup', '12', { description: 'So '.repeat(500) }),
      'description',
    ],
    ['a price Claude was unsure of', dish('Soup', '12', { unsure: ['price'] }), 'price'],
  ])('with %s needs a look', (_, made, reason) => {
    const { item } = only(made);
    expect(item.review_reasons).toEqual([reason]);
    expect(item.ai_confidence).toBeLessThan(1);
    expect(item.name).not.toBe('');
    expect(item.base_price_cents === null).toBe(made.price === 'MP');
  });

  it('keeps its sizes, and the price comes from them', () => {
    const { item } = only(
      dish('Wings', '', {
        sizes: [
          { name: '6 pc', price: '9' },
          { name: '12 pc', price: '$16' },
        ],
      }),
    );
    expect(item.base_price_cents).toBeNull();
    expect(item.variants.map(({ name, price_cents }) => [name, price_cents])).toEqual([
      ['6 pc', 900],
      ['12 pc', 1600],
    ]);
    expect(item.review_reasons).toEqual([]);
  });

  it('with one size has a price, and the size says how much it is', () => {
    const { item } = only(dish('Wings', '', { sizes: [{ name: '6 pc', price: '9' }] }));
    expect(item).toMatchObject({
      base_price_cents: 900,
      variants: [],
      extras: { portion: '6 pc' },
      review_reasons: [],
    });
  });

  it('needs a look when a size does not read or there are too many', () => {
    const { item } = only(
      dish('Wine', '', {
        sizes: [
          { name: 'Glass', price: '9' },
          { name: '', price: '38' },
          { name: 'Magnum', price: 'ask' },
        ],
      }),
    );
    expect(item.variants.map(({ name }) => name)).toEqual(['Glass', 'Size 2']);
    expect(item.review_reasons).toEqual(['sizes']);

    const many = only(
      dish('Beer', '', {
        sizes: Array.from({ length: MAX_SIZES_PER_DISH + 2 }, (_, i) => ({
          name: `Size ${String(i)}`,
          price: '5',
        })),
      }),
    );
    expect(many.item.variants).toHaveLength(MAX_SIZES_PER_DISH);
    expect(many.item.review_reasons).toEqual(['sizes']);
  });
});

describe('allergens and diets', () => {
  const tags = (made: Partial<ReadDish>) => {
    const { item } = only(dish('Curry', '14', made));
    return {
      tags: item.tags.map(({ code, status }) => `${code} ${status}`),
      reasons: item.review_reasons,
    };
  };

  it('are the printed ones and the ingredients, the stricter of two', () => {
    expect(
      tags({
        diets: ['halal'],
        allergens: [
          { code: 'dairy', how: 'may_contain', printed: true },
          { code: 'dairy', how: 'contains', printed: false },
          { code: 'egg', how: 'contains', printed: true },
          { code: 'egg', how: 'may_contain', printed: true },
        ],
      }),
    ).toEqual({ tags: ['dairy contains', 'egg contains', 'halal contains'], reasons: [] });
  });

  it('never say a dish is free of something the menu does not', () => {
    expect(
      tags({
        allergens: [
          { code: 'peanut', how: 'free_of', printed: false },
          { code: 'gluten', how: 'free_of', printed: true },
        ],
      }).tags,
    ).toEqual(['gluten free_of']);
  });

  it.each([
    ['vegan', 'dairy'],
    ['vegan', 'egg'],
    ['vegetarian', 'fish'],
    ['gluten_free', 'wheat'],
    ['dairy_free', 'dairy'],
    ['kosher', 'shellfish'],
  ] as const)('need a look when a %s dish names %s', (diet, code) => {
    expect(
      tags({ diets: [diet], allergens: [{ code, how: 'contains', printed: false }] }).reasons,
    ).toEqual(['tags']);
    expect(
      tags({ diets: [diet], allergens: [{ code, how: 'may_contain', printed: true }] }).reasons,
    ).toEqual([]);
  });
});

describe('choices', () => {
  const side = {
    name: 'Side',
    at_least: 1,
    at_most: 1,
    options: [
      { name: 'Fries', extra: '' },
      { name: 'Salad', extra: '+2' },
    ],
  };
  const extras = { name: 'Add', at_least: 0, at_most: 0, options: [{ name: 'Bacon', extra: '3' }] };

  it('are made once, however many dishes have them', () => {
    const [menu] = read([
      section(
        'Burgers',
        [dish('Classic', '15', { choices: [side] }), dish('Smash', '17', { choices: [side] })],
        {
          choicesForAll: [extras],
        },
      ),
      section('Sandwiches', [dish('Club', '14', { choices: [side] })]),
    ]).menus;
    expect(
      menu?.choices.map(({ name, min_select, max_select }) => [name, min_select, max_select]),
    ).toEqual([
      ['Side', 1, 1],
      ['Add', 0, null],
    ]);
    expect(menu?.choices[0]?.options.map(({ price_delta_cents }) => price_delta_cents)).toEqual([
      0, 200,
    ]);
    const ids = menu?.choices.map(({ id }) => id);
    expect(menu?.sections[0]?.items.map(({ choice_ids }) => choice_ids)).toEqual([ids, ids]);
    expect(menu?.sections[1]?.items[0]?.choice_ids).toEqual([ids?.[0]]);
  });

  it.each([
    ['an extra that does not read', { ...side, options: [{ name: 'Fries', extra: '2 or 3' }] }],
    ['a rule that makes no sense', { ...side, at_least: 2, at_most: 1 }],
    [
      'too many options',
      {
        ...side,
        options: Array.from({ length: MAX_OPTIONS_PER_CHOICE + 1 }, (_, i) => ({
          name: `Option ${String(i)}`,
          extra: '',
        })),
      },
    ],
  ])('need a look with %s', (_, choice) => {
    const { item, choices } = only(dish('Burger', '15', { choices: [choice] }));
    expect(item.review_reasons).toEqual(['choices']);
    expect(choices).toHaveLength(1);
  });

  it('need a look when a dish has too many', () => {
    const { item } = only(
      dish('Burger', '15', {
        choices: Array.from({ length: MAX_CHOICES_PER_DISH + 1 }, (_, i) => ({
          ...side,
          name: `Side ${String(i)}`,
        })),
      }),
    );
    expect(item.choice_ids).toHaveLength(MAX_CHOICES_PER_DISH);
    expect(item.review_reasons).toEqual(['choices']);
  });

  it('without an option are nothing, and options are named once', () => {
    const { item, choices } = only(
      dish('Burger', '15', {
        choices: [
          { ...side, options: [] },
          { ...side, name: '', options: [...side.options, { name: 'fries', extra: '' }] },
        ],
      }),
    );
    expect(item.choice_ids).toHaveLength(1);
    expect(choices[0]).toMatchObject({
      name: 'Choose',
      options: [{ name: 'Fries' }, { name: 'Salad' }],
    });
  });
});

describe('a menu', () => {
  it('has each section once, though it goes on over the page', () => {
    const { menus } = read([
      section('Pasta', [dish('Carbonara', '19')], { description: 'Made here' }),
      section('Wine', [dish('Rosso', '9')]),
      section('PASTA', [dish('Cacio e pepe', '18')]),
    ]);
    expect(menus).toHaveLength(1);
    expect(menus[0]?.name).toBe('Menu');
    expect(
      menus[0]?.sections.map(({ name, description, items }) => [
        name,
        description,
        items.map((item) => item.name),
      ]),
    ).toEqual([
      ['Pasta', 'Made here', ['Carbonara', 'Cacio e pepe']],
      ['Wine', null, ['Rosso']],
    ]);
  });

  it('has a dish once when two photos show it, and asks about another price', () => {
    const { menus } = read([
      section('Pasta', [
        dish('Carbonara', '19'),
        dish('carbonara', '$19.00', { description: 'Guanciale' }),
        dish('Carbonara', '24'),
      ]),
    ]);
    expect(
      menus[0]?.sections[0]?.items.map((item) => [
        item.description,
        item.base_price_cents,
        item.review_reasons,
      ]),
    ).toEqual([
      ['Guanciale', 1900, []],
      [null, 2400, ['twice']],
    ]);
  });

  it('is apart from the others, and takes the sections without a name', () => {
    const { menus } = read([
      section('Soups', [dish('Pho', '15')], { menu: 'Lunch' }),
      section('Sides', [dish('Rice', '3')]),
      section('Soups', [dish('Pho', '18')], { menu: 'Dinner' }),
      section('Curries', [dish('Red', '17')], { menu: 'lunch' }),
    ]);
    expect(menus.map(({ name, sections }) => [name, sections.map((one) => one.name)])).toEqual([
      ['Lunch', ['Soups', 'Sides', 'Curries']],
      ['Dinner', ['Soups']],
    ]);
  });

  it('asks about a price far from the others of its section', () => {
    const prices = ['14.50', '16', '1550', '15', '17', '1.60'];
    const { menus } = read([
      section(
        'Mains',
        prices.map((price, i) => dish(`Main ${String(i)}`, price)),
      ),
    ]);
    expect(menus[0]?.sections[0]?.items.map((item) => item.review_reasons)).toEqual([
      [],
      [],
      ['price'],
      [],
      [],
      ['price'],
    ]);
  });

  it('says what could not be read and where dishes may be missing', () => {
    const { notes } = read(
      [
        section('Mains', [dish('Burger', '15')], { count: 10 }),
        section('Wine', [], { failed: true, count: 12 }),
        section('Beer', [], { failed: true, count: 3 }),
      ],
      ['Page 2 is blurred.', 'Page 2 is blurred.', ' '],
    );
    expect(notes).toEqual([
      "We couldn't read “Wine”, “Beer”. Add those dishes yourself, or import them again.",
      'We may have missed dishes in “Mains”. Compare them with your menu.',
      'Page 2 is blurred.',
    ]);
  });

  it('keeps the dishes of too many sections together in the last', () => {
    const { menus, notes } = read(
      Array.from({ length: MAX_MENU_SECTIONS + 2 }, (_, i) =>
        section(`Section ${String(i)}`, [dish(`Dish ${String(i)}`, '10')]),
      ),
    );
    expect(menus[0]?.sections).toHaveLength(MAX_MENU_SECTIONS);
    expect(menus[0]?.sections.at(-1)?.items).toHaveLength(3);
    expect(notes).toEqual([]);
  });

  it('holds so many dishes, and says how many were left out', () => {
    const { menus, notes } = read(
      ['Food', 'Wine'].map((name) =>
        section(
          name,
          Array.from({ length: MAX_MENU_DISHES / 2 + 2 }, (_, i) =>
            dish(`${name} ${String(i)}`, '10'),
          ),
        ),
      ),
    );
    expect(menus[0]?.sections.map(({ items }) => items.length)).toEqual([
      MAX_MENU_DISHES / 2 + 2,
      MAX_MENU_DISHES / 2 - 2,
    ]);
    expect(notes).toEqual([`A menu holds ${String(MAX_MENU_DISHES)} dishes, so 4 were left out.`]);
  });

  it('is one of a few: the sections of any more go on the last', () => {
    const { menus } = read(
      Array.from({ length: MAX_IMPORTED_MENUS + 1 }, (_, i) =>
        section(`Section ${String(i)}`, [dish('Tea', '3')], { menu: `Menu ${String(i)}` }),
      ),
    );
    expect(menus).toHaveLength(MAX_IMPORTED_MENUS);
    expect(menus.at(-1)?.sections).toHaveLength(2);
  });

  it('is nothing without a dish', () => {
    expect(toMenus([], [])).toBeNull();
    expect(toMenus([section('Mains', [])], [])).toBeNull();
    expect(toMenus([section('Mains', [dish('')])], [])).toBeNull();
  });
});
