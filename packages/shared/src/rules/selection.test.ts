import { describe, expect, it } from 'vitest';

import { MAX_ITEM_QUANTITY } from '../constants';
import {
  burrata,
  IDS,
  margherita,
  menuItem,
  pasta,
  pastaShapeGroup,
  toppingsGroup,
  uuid,
} from './fixtures/menu';
import {
  canPick,
  checkSelection,
  groupIssue,
  initialSelection,
  pickedIn,
  selectVariant,
  setQuantity,
  toCartLine,
  toggleOption,
} from './selection';

describe('initialSelection', () => {
  it('starts with the default size and default options, one of each', () => {
    expect(initialSelection(margherita)).toEqual({
      variantId: IDS.small,
      optionIds: [],
      quantity: 1,
    });
    expect(initialSelection(pasta)).toEqual({
      variantId: null,
      optionIds: [IDS.spaghetti],
      quantity: 1,
    });
  });

  it('does not pick a default option the kitchen switched off', () => {
    const item = menuItem({
      id: uuid(950),
      name: 'Salad',
      modifier_groups: [
        {
          ...pastaShapeGroup,
          options: pastaShapeGroup.options.map((option) =>
            option.id === IDS.spaghetti ? { ...option, is_available: false } : option,
          ),
        },
      ],
    });
    expect(initialSelection(item).optionIds).toEqual([]);
  });
});

describe('toggleOption', () => {
  it('adds picks in the order the diner makes them, up to the group maximum', () => {
    let selection = initialSelection(margherita);
    selection = toggleOption(toppingsGroup, selection, IDS.prosciutto);
    selection = toggleOption(toppingsGroup, selection, IDS.basil);
    expect(selection.optionIds).toEqual([IDS.prosciutto, IDS.basil]);

    // The maximum is 2: a third pick is ignored and cannot be made.
    expect(canPick(toppingsGroup, selection, IDS.mushrooms)).toBe(false);
    expect(toggleOption(toppingsGroup, selection, IDS.mushrooms)).toBe(selection);
    expect(pickedIn(toppingsGroup, selection)).toBe(2);

    // Unpicking makes room again.
    selection = toggleOption(toppingsGroup, selection, IDS.prosciutto);
    expect(selection.optionIds).toEqual([IDS.basil]);
    expect(canPick(toppingsGroup, selection, IDS.mushrooms)).toBe(true);
  });

  it('never picks an option the kitchen switched off', () => {
    const selection = initialSelection(margherita);
    expect(canPick(toppingsGroup, selection, IDS.olives)).toBe(false);
    expect(toggleOption(toppingsGroup, selection, IDS.olives)).toBe(selection);
  });

  it('replaces the pick in a single-choice group, and keeps a required one picked', () => {
    let selection = initialSelection(pasta);
    selection = toggleOption(pastaShapeGroup, selection, IDS.penne);
    expect(selection.optionIds).toEqual([IDS.penne]);

    // Tapping the picked option of a required single choice leaves it picked.
    expect(toggleOption(pastaShapeGroup, selection, IDS.penne)).toBe(selection);
  });

  it('lets an optional single choice be cleared', () => {
    const optional = { ...pastaShapeGroup, min_select: 0 };
    const selection = toggleOption(optional, initialSelection(pasta), IDS.spaghetti);
    expect(selection.optionIds).toEqual([]);
  });
});

describe('checkSelection', () => {
  it('prices the picks with the shared rules', () => {
    let selection = selectVariant(initialSelection(margherita), IDS.large);
    selection = toggleOption(toppingsGroup, selection, IDS.mushrooms);
    selection = setQuantity(selection, 2);

    // Large $20 + mushrooms $2, twice.
    expect(checkSelection(margherita, selection)).toEqual({
      ok: true,
      unitCents: 2200,
      totalCents: 4400,
    });
  });

  it('says which group still needs a pick', () => {
    const selection = { ...initialSelection(pasta), optionIds: [] };
    const check = checkSelection(pasta, selection);

    expect(check.ok).toBe(false);
    if (check.ok) return;
    expect(groupIssue(check.issues, IDS.pastaShape)).toMatchObject({
      code: 'too_few_options',
      min: 1,
      selected: 0,
    });
    expect(groupIssue(check.issues, IDS.toppings)).toBeUndefined();
  });

  it('refuses too many picks even if they got in some other way', () => {
    const selection = {
      ...initialSelection(margherita),
      optionIds: [IDS.basil, IDS.mushrooms, IDS.prosciutto],
    };
    const check = checkSelection(margherita, selection);
    expect(check.ok).toBe(false);
    if (check.ok) return;
    expect(groupIssue(check.issues, IDS.toppings)?.code).toBe('too_many_options');
  });
});

describe('setQuantity', () => {
  it('keeps the quantity between 1 and the most the kitchen takes', () => {
    const selection = initialSelection(burrata);
    expect(setQuantity(selection, 0).quantity).toBe(1);
    expect(setQuantity(selection, MAX_ITEM_QUANTITY + 5).quantity).toBe(MAX_ITEM_QUANTITY);
    expect(setQuantity(selection, 3).quantity).toBe(3);
  });
});

describe('toCartLine', () => {
  it('copies the picks into a cart line', () => {
    const selection = toggleOption(toppingsGroup, initialSelection(margherita), IDS.basil);
    expect(toCartLine(margherita, selection)).toEqual({
      itemId: IDS.margherita,
      variantId: IDS.small,
      optionIds: [IDS.basil],
      quantity: 1,
    });
  });
});
