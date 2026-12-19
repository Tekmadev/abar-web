/**
 * Groups on the Orders screen (W6c-2), for the Supabase stand-in (supabase-mock.ts): a table of
 * three with one round and its bill, which a test makes with `POST /mock/groups`. Guests order
 * together in the app only, so nothing here plays their side. Fictional people and prices.
 */
import { randomUUID } from 'node:crypto';

import type { BoardGroup, PlacedOrder, PlacedOrderItem } from '@tekmadev/abar-shared/schemas';

/** A group, without its round's status, which the order itself holds. */
export interface MockGroup {
  slug: string;
  group: BoardGroup;
  cleared: boolean;
}

type Answer = readonly [number, unknown];

const item = (
  name: string,
  cents: number,
  memberId: string,
  more: Partial<PlacedOrderItem> = {},
): PlacedOrderItem => ({
  item_id: null,
  name_snapshot: name,
  variant_snapshot: null,
  modifiers_snapshot: [],
  quantity: 1,
  unit_price_cents: cents,
  line_total_cents: cents,
  notes: null,
  has_note: false,
  member_id: memberId,
  for_everyone: false,
  ...more,
});

/**
 * Maya (the host) had a carbonara, the second Sam a Margherita with a note, and they share a
 * tiramisu with the first Sam. Everyone pays their own.
 */
export function makeGroup(
  slug: string,
  place: { restaurantId: string; currency: string; dailyNumber: number; table: string },
): { group: MockGroup; order: PlacedOrder } {
  const now = new Date().toISOString();
  const [maya, sam, sam2] = [randomUUID(), randomUUID(), randomUUID()];
  const people = [
    { id: maya, first_name: 'Maya', seat: 0 },
    { id: sam, first_name: 'Sam', seat: 1 },
    { id: sam2, first_name: 'Sam', seat: 2 },
  ];
  const id = randomUUID();
  const order: PlacedOrder = {
    id: randomUUID(),
    restaurant_id: place.restaurantId,
    daily_number: place.dailyNumber,
    status: 'new',
    channel: 'app',
    table_label: place.table,
    notes: null,
    subtotal_cents: 5800,
    currency: place.currency,
    cancel_reason: null,
    created_at: now,
    updated_at: now,
    items: [
      item('Carbonara', 2400, maya),
      item('Margherita', 2200, sam2, { notes: 'No basil', has_note: true }),
      item('Tiramisu', 1200, maya, { for_everyone: true }),
    ],
    group: { id, round: 1, me: null, host: maya, my_cents: null, members: people },
  };
  const group: BoardGroup = {
    id,
    status: 'open',
    started_at: now,
    table_label: place.table,
    host: maya,
    members: people.map((person) => ({ ...person, status: 'in', ready: false })),
    rounds: [
      {
        order_id: order.id,
        round: 1,
        daily_number: order.daily_number,
        status: order.status,
        subtotal_cents: order.subtotal_cents,
        created_at: now,
      },
    ],
    bill: {
      split: 'own',
      subtotal_cents: 5800,
      total_cents: null,
      parts: [
        { member_id: maya, cents: 2800, paid_cents: 0 },
        { member_id: sam, cents: 400, paid_cents: 0 },
        { member_id: sam2, cents: 2600, paid_cents: 0 },
      ],
    },
  };
  return { group: { slug, group, cleared: false }, order };
}

/** The groups on a restaurant's board: not closed by staff, with a round that stands. */
export function groupsOnBoard(
  groups: readonly MockGroup[],
  slug: string,
  orders: ReadonlyMap<string, { order: PlacedOrder }>,
): BoardGroup[] {
  return groups
    .filter((each) => each.slug === slug && !each.cleared)
    .map(({ group }) => ({
      ...group,
      rounds: group.rounds.map((round) => ({
        ...round,
        status: orders.get(round.order_id)?.order.status ?? round.status,
      })),
    }))
    .filter((group) => group.rounds.some((round) => round.status !== 'cancelled'));
}

/** `set_group_member_paid` and `close_group_from_screen`; `changed` says whether to broadcast. */
export function answerGroup(
  groups: readonly MockGroup[],
  name: string,
  args: Record<string, unknown>,
  slug: string,
): { answer: Answer; changed: string | null } {
  const found = groups.find(
    (each) => each.group.id === args.p_group_id && each.slug === slug && !each.cleared,
  );
  const refuse = (error: string, more: object = {}) =>
    ({ answer: [200, { ok: false, error, ...more }], changed: null }) as const;
  if (found === undefined) return refuse('not_found');
  if (name === 'rpc/close_group_from_screen') {
    found.cleared = true;
    return { answer: [200, { ok: true }], changed: found.group.id };
  }
  const part = found.group.bill.parts.find((each) => each.member_id === args.p_member_id);
  if (part === undefined) return refuse('member_not_found');
  const cents = typeof args.p_cents === 'number' ? args.p_cents : null;
  if (cents !== null && cents !== part.cents) return refuse('changed', { group: found.group });
  part.paid_cents = cents ?? 0;
  return { answer: [200, { ok: true, group: found.group }], changed: found.group.id };
}
