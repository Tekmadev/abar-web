import { describe, expect, it } from 'vitest';

import type { MenuItem, MenuModifierGroup } from '../schemas/menu';
import { defaultSelection, resolveModifiers } from './modifiers';

const option = (
  id: string,
  price: number,
  extra: { is_default?: boolean; is_available?: boolean } = {},
) => ({
  id,
  name: id,
  price_delta_cents: price,
  is_default: extra.is_default ?? false,
  is_available: extra.is_available ?? true,
});

const toppings: MenuModifierGroup = {
  id: 'toppings',
  name: 'Extra toppings',
  min_select: 0,
  max_select: 3,
  free_quantity: 1,
  options: [
    option('cheese', 250),
    option('olives', 200),
    option('basil', 0),
    option('no-sauce', -100),
    option('truffle', 900, { is_available: false }),
  ],
};

const crust: MenuModifierGroup = {
  id: 'crust',
  name: 'Choose a crust',
  min_select: 1,
  max_select: 1,
  free_quantity: 0,
  options: [option('classic', 0, { is_default: true }), option('gf', 400)],
};

describe('resolveModifiers', () => {
  it('charges each pick, the first paid pick in a group free', () => {
    const result = resolveModifiers([crust, toppings], ['olives', 'gf', 'cheese']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.selected.map((s) => [s.option.id, s.free, s.chargedCents])).toEqual([
      ['gf', false, 400],
      ['olives', true, 0],
      ['cheese', false, 250],
    ]);
  });

  it('free picks skip options that cost nothing or lower the price', () => {
    const result = resolveModifiers([crust, toppings], ['classic', 'basil', 'no-sauce', 'cheese']);
    expect(result.ok && result.selected.map((s) => s.chargedCents)).toEqual([0, 0, -100, 0]);
  });

  it('enforces minimum and maximum picks per group', () => {
    const result = resolveModifiers([crust, toppings], ['cheese', 'olives', 'basil', 'no-sauce']);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues).toEqual([
      { code: 'too_few_options', groupId: 'crust', min: 1, selected: 0 },
      { code: 'too_many_options', groupId: 'toppings', max: 3, selected: 4 },
    ]);
  });

  it('rejects unknown, repeated and unavailable options', () => {
    const result = resolveModifiers([crust, toppings], ['classic', 'classic', 'ghost', 'truffle']);
    expect(!result.ok && result.issues).toEqual([
      { code: 'option_duplicate', optionId: 'classic' },
      { code: 'option_not_found', optionId: 'ghost' },
      { code: 'option_unavailable', optionId: 'truffle', groupId: 'toppings' },
    ]);
  });

  it('allows any number of picks when a group has no maximum', () => {
    const open = { ...toppings, max_select: null };
    expect(resolveModifiers([open], ['cheese', 'olives', 'basil', 'no-sauce']).ok).toBe(true);
  });
});

describe('defaultSelection', () => {
  const item = {
    variants: [
      { id: 'half', name: 'Half', price_cents: 1300, is_default: false },
      { id: 'full', name: 'Full', price_cents: 1900, is_default: true },
    ],
    modifier_groups: [
      crust,
      {
        ...toppings,
        max_select: 1,
        options: [
          option('a', 0, { is_default: true }),
          option('b', 0, { is_default: true }),
          option('c', 0, { is_default: true, is_available: false }),
        ],
      },
      { ...toppings, max_select: null, options: [option('d', 0, { is_default: true })] },
    ],
  } as unknown as MenuItem;

  it('picks the default variant and available default options, up to each maximum', () => {
    expect(defaultSelection(item)).toEqual({ variantId: 'full', optionIds: ['classic', 'a', 'd'] });
  });

  it('has no variant when the item has none', () => {
    expect(defaultSelection({ ...item, variants: [], modifier_groups: [] })).toEqual({
      variantId: null,
      optionIds: [],
    });
  });
});
