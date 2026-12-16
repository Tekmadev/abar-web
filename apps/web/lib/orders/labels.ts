import { t } from '@tekmadev/abar-shared/copy';
import type { PlacedOrderItem } from '@tekmadev/abar-shared/schemas';

/** "With Large, Mushrooms" for a placed line with a size or choices, else null. */
export function placedChoices(item: PlacedOrderItem): string | null {
  const names = [
    item.variant_snapshot?.name,
    ...item.modifiers_snapshot.map((modifier) => modifier.name),
  ].filter((name): name is string => name !== undefined && name !== '');
  return names.length === 0 ? null : t('cart.lineChoices', { choices: names.join(', ') });
}

/** The menu link from an order: back to the same table, so the next order knows it too. */
export function menuPathFor(slug: string, tableLabel: string | null): string {
  return tableLabel === null ? `/r/${slug}` : `/r/${slug}?t=${encodeURIComponent(tableLabel)}`;
}
