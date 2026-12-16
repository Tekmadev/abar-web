import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { MAX_ITEM_QUANTITY } from '../constants';
import fixture from '../schemas/fixtures/seed-public-api.json';
import type { CartLineInput } from '../schemas/inputs';
import { type MenuItem, PublishedMenu } from '../schemas/menu';
import { OrderLineRecord } from '../schemas/orders';
import { indexMenu, priceCart, priceLine } from './pricing';

const menu = PublishedMenu.parse(fixture.menus['bella-casa']);
const items = [...indexMenu(menu).values()].map((entry) => entry.item);

function item(name: string): MenuItem {
  const found = items.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`No ${name} on the demo menu`);
  return found;
}

function optionId(menuItem: MenuItem, name: string): string {
  for (const group of menuItem.modifier_groups) {
    const found = group.options.find((option) => option.name === name);
    if (found !== undefined) return found.id;
  }
  throw new Error(`No option ${name} on ${menuItem.name}`);
}

function variantId(menuItem: MenuItem, name: string): string {
  const found = menuItem.variants.find((variant) => variant.name === name);
  if (found === undefined) throw new Error(`No variant ${name} on ${menuItem.name}`);
  return found.id;
}

const line = (menuItem: MenuItem, extra: Partial<CartLineInput> = {}): CartLineInput => ({
  itemId: menuItem.id,
  variantId: null,
  optionIds: [],
  quantity: 1,
  ...extra,
});

const margherita = item('Margherita');
const spaghetti = item('Spaghetti al pomodoro');
const bistecca = item('Bistecca');
const panino = item('Panino caprese');

const margheritaLine = line(margherita, {
  optionIds: [
    optionId(margherita, 'Classic'),
    optionId(margherita, 'Mushrooms'),
    optionId(margherita, 'Black olives'),
  ],
  quantity: 2,
  notes: 'No basil',
});

// Friday 11 December 2026 at noon in Toronto: weekday lunch is on.
const fridayNoon = new Date('2026-12-11T17:00:00Z');
const saturdayNoon = new Date('2026-12-12T17:00:00Z');

describe('priceLine', () => {
  it('adds modifier charges to the base price, with the first paid topping free', () => {
    const result = priceLine(margherita, margheritaLine);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 18.00 + mushrooms free + olives 2.00 = 20.00, times 2.
    expect(result.line.unit_price_cents).toBe(2000);
    expect(result.line.line_total_cents).toBe(4000);
    expect(result.line.notes).toBe('No basil');
    expect(result.line.modifiers_snapshot.map((m) => [m.name, m.free])).toEqual([
      ['Classic', false],
      ['Mushrooms', true],
      ['Black olives', false],
    ]);
    expect(OrderLineRecord.safeParse(result.line).success).toBe(true);
  });

  it('prices from the chosen variant', () => {
    const result = priceLine(
      spaghetti,
      line(spaghetti, {
        variantId: variantId(spaghetti, 'Half'),
        optionIds: [optionId(spaghetti, 'Gluten-free penne')],
      }),
    );
    expect(result.ok && result.line.unit_price_cents).toBe(1300 + 300);
    expect(result.ok && result.line.variant_snapshot?.name).toBe('Half');
    expect(result.ok && result.line.notes).toBeNull();
  });

  it('needs a variant exactly when the item has variants', () => {
    expect(priceLine(spaghetti, line(spaghetti))).toEqual({
      ok: false,
      issues: [{ line: 0, code: 'variant_required' }],
    });
    expect(
      priceLine(
        spaghetti,
        line(spaghetti, { variantId: variantId(item('Fettuccine Alfredo'), 'Full') }),
      ),
    ).toEqual({ ok: false, issues: [{ line: 0, code: 'variant_not_found' }] });
    expect(
      priceLine(
        margherita,
        line(margherita, {
          variantId: variantId(spaghetti, 'Full'),
          optionIds: [optionId(margherita, 'Classic')],
        }),
        3,
      ),
    ).toEqual({ ok: false, issues: [{ line: 3, code: 'variant_not_allowed' }] });
  });

  it('reports modifier problems with the line number', () => {
    expect(priceLine(bistecca, line(bistecca), 2)).toEqual({
      ok: false,
      issues: [
        {
          line: 2,
          code: 'too_few_options',
          groupId: bistecca.modifier_groups[0]?.id,
          min: 1,
          selected: 0,
        },
      ],
    });
  });

  it('refuses an item with no price and a price below zero', () => {
    const noPrice = { ...panino, base_price_cents: null };
    expect(priceLine(noPrice, line(noPrice))).toEqual({
      ok: false,
      issues: [{ line: 0, code: 'price_missing' }],
    });
    const cheap = {
      ...panino,
      base_price_cents: 100,
      modifier_groups: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Discount',
          min_select: 0,
          max_select: 1,
          free_quantity: 0,
          options: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              name: 'Staff discount',
              price_delta_cents: -500,
              is_default: false,
              is_available: true,
            },
          ],
        },
      ],
    };
    expect(
      priceLine(cheap, line(cheap, { optionIds: ['00000000-0000-4000-8000-000000000002'] })),
    ).toEqual({ ok: false, issues: [{ line: 0, code: 'negative_price' }] });
  });

  it('line total is always unit price times quantity, and never below the base price', () => {
    const toppings = margherita.modifier_groups[1]?.options.map((option) => option.id) ?? [];
    fc.assert(
      fc.property(
        fc.subarray(toppings, { maxLength: 4 }),
        fc.integer({ min: 1, max: MAX_ITEM_QUANTITY }),
        (picked, quantity) => {
          const result = priceLine(
            margherita,
            line(margherita, { optionIds: [optionId(margherita, 'Classic'), ...picked], quantity }),
          );
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          expect(result.line.line_total_cents).toBe(result.line.unit_price_cents * quantity);
          expect(result.line.unit_price_cents).toBeGreaterThanOrEqual(1800);
        },
      ),
    );
  });
});

describe('priceCart', () => {
  it('prices a whole order', () => {
    const result = priceCart(
      menu,
      [margheritaLine, line(spaghetti, { variantId: variantId(spaghetti, 'Full') }), line(panino)],
      fridayNoon,
    );
    expect(result).toMatchObject({ ok: true, subtotalCents: 4000 + 1900 + 1500, currency: 'CAD' });
  });

  it("respects a section's serving hours in the restaurant's time zone", () => {
    expect(priceCart(menu, [line(panino)], saturdayNoon)).toEqual({
      ok: false,
      issues: [{ line: 0, code: 'not_available_now', section: 'Pranzo' }],
    });
  });

  it('reports every problem in one go', () => {
    const unavailable = {
      ...margherita,
      id: '00000000-0000-4000-8000-0000000000a1',
      is_available: false,
    };
    const soldOut = {
      ...margherita,
      id: '00000000-0000-4000-8000-0000000000a2',
      sold_out_until: '2026-12-11T23:00:00+00:00',
    };
    const wasSoldOut = {
      ...margherita,
      id: '00000000-0000-4000-8000-0000000000a3',
      sold_out_until: '2026-12-11T12:00:00+00:00',
    };
    const extended = structuredClone(menu);
    extended.menus[0]?.sections[0]?.items.push(unavailable, soldOut, wasSoldOut);

    const result = priceCart(
      extended,
      [
        line(unavailable),
        line(soldOut),
        line({ ...margherita, id: '00000000-0000-4000-8000-0000000000ff' }),
        line(spaghetti),
        line(wasSoldOut, { optionIds: [optionId(margherita, 'Classic')] }),
      ],
      fridayNoon,
    );
    expect(result).toEqual({
      ok: false,
      issues: [
        { line: 0, code: 'item_unavailable' },
        { line: 1, code: 'item_sold_out', until: '2026-12-11T23:00:00+00:00' },
        { line: 2, code: 'item_not_found' },
        { line: 3, code: 'variant_required' },
      ],
    });
  });

  it('refuses an empty cart and an absurd total', () => {
    expect(priceCart(menu, [], fridayNoon)).toEqual({
      ok: false,
      issues: [{ line: -1, code: 'cart_empty' }],
    });
    const pricey = {
      ...bistecca,
      id: '00000000-0000-4000-8000-0000000000b1',
      base_price_cents: 9_000_000,
      modifier_groups: [],
    };
    const extended = structuredClone(menu);
    extended.menus[0]?.sections[0]?.items.push(pricey);
    expect(priceCart(extended, [line(pricey, { quantity: 20 })], fridayNoon)).toEqual({
      ok: false,
      issues: [{ line: -1, code: 'subtotal_too_large' }],
    });
  });

  it('refuses a dish whose choices take one unit past the largest price, as the server does', () => {
    const topPrice = {
      ...bistecca,
      id: '00000000-0000-4000-8000-0000000000b2',
      base_price_cents: 9_900_000,
      modifier_groups: [
        {
          id: '00000000-0000-4000-8000-0000000000b3',
          name: 'Truffle',
          min_select: 0,
          max_select: 1,
          free_quantity: 0,
          options: [
            {
              id: '00000000-0000-4000-8000-0000000000b4',
              name: 'Shaved truffle',
              price_delta_cents: 200_000,
              is_default: false,
              is_available: true,
            },
          ],
        },
      ],
    };
    const extended = structuredClone(menu);
    extended.menus[0]?.sections[0]?.items.push(topPrice);
    expect(priceCart(extended, [line(topPrice)], fridayNoon)).toMatchObject({ ok: true });
    expect(
      priceCart(
        extended,
        [line(topPrice, { optionIds: ['00000000-0000-4000-8000-0000000000b4'] })],
        fridayNoon,
      ),
    ).toEqual({ ok: false, issues: [{ line: -1, code: 'subtotal_too_large' }] });
  });
});
