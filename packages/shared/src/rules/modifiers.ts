import type { MenuItem, MenuModifierGroup, MenuModifierOption } from '../schemas/menu';

export type ModifierIssue =
  | { readonly code: 'option_not_found'; readonly optionId: string }
  | { readonly code: 'option_duplicate'; readonly optionId: string }
  | { readonly code: 'option_unavailable'; readonly optionId: string; readonly groupId: string }
  | {
      readonly code: 'too_few_options';
      readonly groupId: string;
      readonly min: number;
      readonly selected: number;
    }
  | {
      readonly code: 'too_many_options';
      readonly groupId: string;
      readonly max: number;
      readonly selected: number;
    };

export interface SelectedModifier {
  readonly group: MenuModifierGroup;
  readonly option: MenuModifierOption;
  /** Charged at 0 because it is within the group's free quantity. */
  readonly free: boolean;
  /** What the guest pays for this option: 0 when free, otherwise its price change. */
  readonly chargedCents: number;
}

export type ModifierResult =
  | { readonly ok: true; readonly selected: readonly SelectedModifier[] }
  | { readonly ok: false; readonly issues: readonly ModifierIssue[] };

/**
 * Checks a guest's modifier picks for an item against its groups' rules and works out what
 * each pick costs.
 *
 * - Every option must belong to one of the item's groups, be available and be picked once.
 * - Each group needs at least `min_select` and at most `max_select` picks.
 * - The first `free_quantity` picks in a group, in the order the guest picked them, are
 *   free. Only options that cost extra use up a free pick; an option that lowers the price
 *   keeps its discount.
 */
export function resolveModifiers(
  groups: readonly MenuModifierGroup[],
  optionIds: readonly string[],
): ModifierResult {
  const issues: ModifierIssue[] = [];
  const owner = new Map<string, { group: MenuModifierGroup; option: MenuModifierOption }>();
  for (const group of groups) {
    for (const option of group.options) owner.set(option.id, { group, option });
  }

  const seen = new Set<string>();
  const picked: { group: MenuModifierGroup; option: MenuModifierOption }[] = [];
  for (const optionId of optionIds) {
    if (seen.has(optionId)) {
      issues.push({ code: 'option_duplicate', optionId });
      continue;
    }
    seen.add(optionId);
    const found = owner.get(optionId);
    if (found === undefined) {
      issues.push({ code: 'option_not_found', optionId });
      continue;
    }
    if (!found.option.is_available) {
      issues.push({ code: 'option_unavailable', optionId, groupId: found.group.id });
      continue;
    }
    picked.push(found);
  }

  const selected: SelectedModifier[] = [];
  for (const group of groups) {
    const inGroup = picked.filter((pick) => pick.group.id === group.id);
    if (inGroup.length < group.min_select) {
      issues.push({
        code: 'too_few_options',
        groupId: group.id,
        min: group.min_select,
        selected: inGroup.length,
      });
    }
    if (group.max_select !== null && inGroup.length > group.max_select) {
      issues.push({
        code: 'too_many_options',
        groupId: group.id,
        max: group.max_select,
        selected: inGroup.length,
      });
    }
    let freeLeft = group.free_quantity;
    for (const { option } of inGroup) {
      const free = freeLeft > 0 && option.price_delta_cents > 0;
      if (free) freeLeft -= 1;
      selected.push({ group, option, free, chargedCents: free ? 0 : option.price_delta_cents });
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, selected };
}

/** The picks a menu starts with: the default variant and each group's default options. */
export function defaultSelection(item: MenuItem): {
  variantId: string | null;
  optionIds: string[];
} {
  const variant = item.variants.find((v) => v.is_default) ?? null;
  const optionIds: string[] = [];
  for (const group of item.modifier_groups) {
    const defaults = group.options.filter((option) => option.is_default && option.is_available);
    const limit = group.max_select ?? defaults.length;
    optionIds.push(...defaults.slice(0, limit).map((option) => option.id));
  }
  return { variantId: variant?.id ?? null, optionIds };
}
