import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { localMoment, weekdayName } from '@tekmadev/abar-shared/rules';
import type { PlacedOrder, PlacedOrderItem } from '@tekmadev/abar-shared/schemas';

import { DINER_LOCALE, timeOfDay } from '@/lib/restaurants/labels';

/** "Table 12", or "No table" for a counter order. */
export function ticketTable(order: Pick<PlacedOrder, 'table_label'>): string {
  return order.table_label === null
    ? tStaff('ordersScreen.noTable')
    : tStaff('ordersScreen.table', { table: order.table_label });
}

const MINUTE = 60_000;

/** "just now", "3 min", "2 hr": how long ago the order came in, by the board's clock. */
export function orderAge(createdAt: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(createdAt)) / MINUTE);
  if (!(minutes >= 1)) return tStaff('ordersScreen.age.justNow');
  if (minutes < 60) return tStaffPlural('ordersScreen.age.minutes', minutes);
  return tStaffPlural('ordersScreen.age.hours', Math.floor(minutes / 60));
}

/** "#12 · 3 min". */
export function ticketNumberAndAge(order: PlacedOrder, nowMs: number): string {
  return tStaff('ordersScreen.numberAndAge', {
    number: order.daily_number,
    age: orderAge(order.created_at, nowMs),
  });
}

/** "Large, Extra basil": the size and choices on a line, as the kitchen reads them. */
export function ticketChoices(item: PlacedOrderItem): string | null {
  const names = [
    item.variant_snapshot?.name,
    ...item.modifiers_snapshot.map((modifier) => modifier.name),
  ].filter((name): name is string => name !== undefined && name !== '');
  return names.length === 0 ? null : names.join(', ');
}

/** "Friday 8:16 p.m." in the restaurant's time zone. */
export function boardClock(nowMs: number, timeZone: string): string {
  const moment = localMoment(new Date(nowMs), timeZone);
  return tStaff('ordersScreen.clock', {
    day: weekdayName(moment.day, DINER_LOCALE),
    time: timeOfDay(moment.minutes),
  });
}
