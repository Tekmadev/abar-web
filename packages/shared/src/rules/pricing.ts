import { MAX_PRICE_CENTS, MAX_SUBTOTAL_CENTS } from '../constants';
import type { CartLineInput } from '../schemas/inputs';
import type { MenuItem, MenuSection, PublishedMenu } from '../schemas/menu';
import type { ModifierSnapshot, OrderLineRecord } from '../schemas/orders';
import { type ModifierIssue, resolveModifiers } from './modifiers';
import { isInWeeklyWindow, localMoment } from './time';

/**
 * Cart pricing. The server prices every order with these functions from the published menu
 * it loads itself; the apps use the same functions to show running totals. A client total
 * is never trusted.
 */

export type CartIssue =
  | { readonly line: number; readonly code: 'item_not_found' | 'item_unavailable' }
  | { readonly line: number; readonly code: 'item_sold_out'; readonly until: string }
  | { readonly line: number; readonly code: 'not_available_now'; readonly section: string }
  | {
      readonly line: number;
      readonly code: 'variant_required' | 'variant_not_found' | 'variant_not_allowed';
    }
  | { readonly line: number; readonly code: 'price_missing' | 'negative_price' }
  | (ModifierIssue & { readonly line: number })
  | { readonly line: -1; readonly code: 'cart_empty' | 'subtotal_too_large' };

export type CartIssueCode = CartIssue['code'];

export type LineResult =
  | { readonly ok: true; readonly line: OrderLineRecord }
  | { readonly ok: false; readonly issues: readonly CartIssue[] };

export type CartResult =
  | {
      readonly ok: true;
      readonly lines: readonly OrderLineRecord[];
      readonly subtotalCents: number;
      readonly currency: string;
    }
  | { readonly ok: false; readonly issues: readonly CartIssue[] };

export interface MenuEntry {
  readonly item: MenuItem;
  readonly section: MenuSection;
}

/** Every item of a published menu by id. */
export function indexMenu(menu: PublishedMenu): ReadonlyMap<string, MenuEntry> {
  const index = new Map<string, MenuEntry>();
  for (const entry of menu.menus) {
    for (const section of entry.sections) {
      for (const item of section.items) index.set(item.id, { item, section });
    }
  }
  return index;
}

/**
 * Prices one line from the item's menu data: the variant's price (or the base price when the
 * item has no variants) plus each modifier's charge, times the quantity. Does not check
 * whether the item can be ordered right now; `priceCart` does that.
 */
export function priceLine(item: MenuItem, input: CartLineInput, lineIndex = 0): LineResult {
  const issues: CartIssue[] = [];
  let basePrice: number | null = null;
  let variantSnapshot: OrderLineRecord['variant_snapshot'] = null;

  if (item.variants.length > 0) {
    if (input.variantId === null) {
      issues.push({ line: lineIndex, code: 'variant_required' });
    } else {
      const variant = item.variants.find((v) => v.id === input.variantId);
      if (variant === undefined) {
        issues.push({ line: lineIndex, code: 'variant_not_found' });
      } else {
        basePrice = variant.price_cents;
        variantSnapshot = { id: variant.id, name: variant.name, price_cents: variant.price_cents };
      }
    }
  } else if (input.variantId !== null) {
    issues.push({ line: lineIndex, code: 'variant_not_allowed' });
  } else if (item.base_price_cents === null) {
    issues.push({ line: lineIndex, code: 'price_missing' });
  } else {
    basePrice = item.base_price_cents;
  }

  const modifiers = resolveModifiers(item.modifier_groups, input.optionIds);
  if (!modifiers.ok) {
    issues.push(...modifiers.issues.map((issue) => ({ ...issue, line: lineIndex })));
  }

  // Every failure above left either no base price or no valid modifiers, and an issue.
  if (basePrice === null || !modifiers.ok) return { ok: false, issues };

  const snapshots: ModifierSnapshot[] = modifiers.selected.map((pick) => ({
    group_id: pick.group.id,
    group: pick.group.name,
    option_id: pick.option.id,
    name: pick.option.name,
    price_delta_cents: pick.option.price_delta_cents,
    free: pick.free,
  }));
  const unitPrice = modifiers.selected.reduce((sum, pick) => sum + pick.chargedCents, basePrice);
  if (unitPrice < 0) {
    return { ok: false, issues: [{ line: lineIndex, code: 'negative_price' }] };
  }

  return {
    ok: true,
    line: {
      item_id: item.id,
      name_snapshot: item.name,
      variant_snapshot: variantSnapshot,
      modifiers_snapshot: snapshots,
      quantity: input.quantity,
      unit_price_cents: unitPrice,
      line_total_cents: unitPrice * input.quantity,
      notes: input.notes ?? null,
    },
  };
}

/**
 * Prices a whole cart against a restaurant's published menu at `now`. Fails with every
 * problem found, so the guest can fix them all at once: items that are gone, unavailable,
 * sold out or outside their section's hours, and any variant or modifier problem.
 */
export function priceCart(
  menu: PublishedMenu,
  lines: readonly CartLineInput[],
  now: Date,
): CartResult {
  if (lines.length === 0) return { ok: false, issues: [{ line: -1, code: 'cart_empty' }] };

  const index = indexMenu(menu);
  const moment = localMoment(now, menu.timezone);
  const issues: CartIssue[] = [];
  const priced: OrderLineRecord[] = [];

  lines.forEach((input, line) => {
    const entry = index.get(input.itemId);
    if (entry === undefined) {
      issues.push({ line, code: 'item_not_found' });
      return;
    }
    const { item, section } = entry;
    if (!item.is_available) {
      issues.push({ line, code: 'item_unavailable' });
      return;
    }
    if (item.sold_out_until !== null && Date.parse(item.sold_out_until) > now.getTime()) {
      issues.push({ line, code: 'item_sold_out', until: item.sold_out_until });
      return;
    }
    const window = section.availability;
    if (
      window !== null &&
      !isInWeeklyWindow(moment, window.days, window.start_time, window.end_time)
    ) {
      issues.push({ line, code: 'not_available_now', section: section.name });
      return;
    }
    const result = priceLine(item, input, line);
    if (result.ok) priced.push(result.line);
    else issues.push(...result.issues);
  });

  if (issues.length > 0) return { ok: false, issues };

  // An order line holds at most MAX_PRICE_CENTS per unit (order_items checks it), so a dish
  // whose choices take it past that cannot be ordered here, like a total past the limit.
  const subtotal = priced.reduce((sum, line) => sum + line.line_total_cents, 0);
  if (subtotal > MAX_SUBTOTAL_CENTS || priced.some((l) => l.unit_price_cents > MAX_PRICE_CENTS)) {
    return { ok: false, issues: [{ line: -1, code: 'subtotal_too_large' }] };
  }
  return { ok: true, lines: priced, subtotalCents: subtotal, currency: menu.currency };
}
