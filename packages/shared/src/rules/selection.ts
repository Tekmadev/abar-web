import { MAX_ITEM_QUANTITY } from '../constants';
import type { CartLineInput } from '../schemas/inputs';
import type { MenuItem, MenuModifierGroup } from '../schemas/menu';
import { defaultSelection, type ModifierIssue } from './modifiers';
import { type CartIssue, priceLine } from './pricing';

/**
 * A dish sheet's picks, on the web and in the app: a size (variant), options and a quantity. The rules (min and
 * max per group, free picks, prices) are the shared ones (`priceLine`); this file only
 * keeps the picks in a shape those rules accept, in the order the diner made them, since
 * the first free picks of a group are the first ones picked.
 */
export interface ItemSelection {
  readonly variantId: string | null;
  readonly optionIds: readonly string[];
  readonly quantity: number;
}

/** The default variant and default options, quantity 1. */
export function initialSelection(item: MenuItem): ItemSelection {
  const picks = defaultSelection(item);
  // A default the kitchen switched off is not picked for the diner.
  const available = new Set(
    item.modifier_groups.flatMap((group) =>
      group.options.filter((option) => option.is_available).map((option) => option.id),
    ),
  );
  return {
    variantId: picks.variantId,
    optionIds: picks.optionIds.filter((id) => available.has(id)),
    quantity: 1,
  };
}

export function selectVariant(selection: ItemSelection, variantId: string): ItemSelection {
  return { ...selection, variantId };
}

/** How many options of `group` are picked. */
export function pickedIn(group: MenuModifierGroup, selection: ItemSelection): number {
  const ids = new Set(group.options.map((option) => option.id));
  return selection.optionIds.filter((id) => ids.has(id)).length;
}

/** Whether the group takes exactly one pick, shown as radio buttons. */
export function isSingleChoice(group: MenuModifierGroup): boolean {
  return group.max_select === 1;
}

/** Whether `optionId` can be picked now: available, and the group has room for it. */
export function canPick(
  group: MenuModifierGroup,
  selection: ItemSelection,
  optionId: string,
): boolean {
  const option = group.options.find((candidate) => candidate.id === optionId);
  if (option?.is_available !== true) return false;
  if (selection.optionIds.includes(optionId) || isSingleChoice(group)) return true;
  return group.max_select === null || pickedIn(group, selection) < group.max_select;
}

/**
 * Picks or unpicks an option. In a single-choice group, picking replaces the other pick;
 * a required single choice (min 1) cannot be unpicked, only replaced. Picks past a
 * group's maximum, and unavailable options, are ignored.
 */
export function toggleOption(
  group: MenuModifierGroup,
  selection: ItemSelection,
  optionId: string,
): ItemSelection {
  if (selection.optionIds.includes(optionId)) {
    if (isSingleChoice(group) && group.min_select >= 1) return selection;
    return { ...selection, optionIds: selection.optionIds.filter((id) => id !== optionId) };
  }
  if (!canPick(group, selection, optionId)) return selection;
  if (isSingleChoice(group)) {
    const inGroup = new Set(group.options.map((option) => option.id));
    return {
      ...selection,
      optionIds: [...selection.optionIds.filter((id) => !inGroup.has(id)), optionId],
    };
  }
  return { ...selection, optionIds: [...selection.optionIds, optionId] };
}

export function setQuantity(selection: ItemSelection, quantity: number): ItemSelection {
  const clamped = Math.min(Math.max(Math.round(quantity), 1), MAX_ITEM_QUANTITY);
  return { ...selection, quantity: clamped };
}

export function toCartLine(item: MenuItem, selection: ItemSelection): CartLineInput {
  return {
    itemId: item.id,
    variantId: selection.variantId,
    optionIds: [...selection.optionIds],
    quantity: selection.quantity,
  };
}

export type SelectionCheck =
  | { readonly ok: true; readonly unitCents: number; readonly totalCents: number }
  | { readonly ok: false; readonly issues: readonly CartIssue[] };

/** Prices the picks with the shared rules, or says what is missing. */
export function checkSelection(item: MenuItem, selection: ItemSelection): SelectionCheck {
  const result = priceLine(item, toCartLine(item, selection));
  if (!result.ok) return { ok: false, issues: result.issues };
  return {
    ok: true,
    unitCents: result.line.unit_price_cents,
    totalCents: result.line.line_total_cents,
  };
}

/** The first problem with a group's picks, to show under it. */
export function groupIssue(
  issues: readonly CartIssue[],
  groupId: string,
): Extract<ModifierIssue, { groupId: string }> | undefined {
  for (const issue of issues) {
    if ('groupId' in issue && issue.groupId === groupId) return issue;
  }
  return undefined;
}
