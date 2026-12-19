import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { localMoment, weekdayName } from '@tekmadev/abar-shared/rules';
import type { BoardGroup, PlacedOrder, PlacedOrderItem } from '@tekmadev/abar-shared/schemas';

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

interface NamedGuest {
  id: string;
  first_name: string | null;
  seat: number | null;
}

/**
 * The first names of a group's guests, by member id. The second "Sam" who came in is "Sam 2", so
 * staff never hand over, or charge, the wrong one.
 */
export function guestNames(members: readonly NamedGuest[]): ReadonlyMap<string, string> {
  const times = new Map<string, number>();
  const names = new Map<string, string>();
  for (const member of [...members].sort((a, b) => (a.seat ?? Infinity) - (b.seat ?? Infinity))) {
    const name = member.first_name ?? tStaff('ordersScreen.round.unnamed');
    const key = name.toLowerCase();
    const number = (times.get(key) ?? 0) + 1;
    times.set(key, number);
    names.set(
      member.id,
      number === 1 ? name : tStaff('ordersScreen.round.sameName', { name, number }),
    );
  }
  return names;
}

/** "Round 2 · 4 people", for a round of a group; null for an order of one guest. */
export function ticketRound(order: Pick<PlacedOrder, 'group'>): string | null {
  if (!order.group) return null;
  return [
    tStaff('ordersScreen.round.number', { round: order.group.round }),
    tStaffPlural('ordersScreen.round.people', order.group.members.length),
  ].join(' · ');
}

/** Who a dish is for, in a group's round: a first name, or "Everyone". Null outside a group. */
export function ticketGuest(
  item: Pick<PlacedOrderItem, 'member_id' | 'for_everyone'>,
  names: ReadonlyMap<string, string>,
): string | null {
  if (item.for_everyone) return tStaff('ordersScreen.round.everyone');
  return item.member_id ? (names.get(item.member_id) ?? null) : null;
}

/** "2 rounds · 42 min", under a group's table. Cancelled rounds are not on its bill. */
export function groupRoundsAndAge(group: BoardGroup, nowMs: number): string {
  const rounds = group.rounds.filter((round) => round.status !== 'cancelled').length;
  return tStaff('ordersScreen.groups.roundsAndAge', {
    rounds: tStaffPlural('ordersScreen.groups.rounds', rounds),
    age: orderAge(group.started_at, nowMs),
  });
}

/** What a group still has to pay: each part, less what staff ticked for it. */
export function groupLeftCents(group: BoardGroup): number {
  return group.bill.parts.reduce(
    (left, part) => left + Math.max(0, part.cents - part.paid_cents),
    0,
  );
}

/** "Friday 8:16 p.m." in the restaurant's time zone. */
export function boardClock(nowMs: number, timeZone: string): string {
  const moment = localMoment(new Date(nowMs), timeZone);
  return tStaff('ordersScreen.clock', {
    day: weekdayName(moment.day, DINER_LOCALE),
    time: timeOfDay(moment.minutes),
  });
}
