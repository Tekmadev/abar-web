import { describe, expect, it } from 'vitest';

import {
  Group,
  GroupBroadcast,
  GroupResult,
  groupTopic,
  LockGroupResult,
  SendGroupResult,
  TableGroups,
} from '.';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-12-23T18:30:00.123456+00:00';

const group = {
  id: id(1),
  version: 12,
  cart_version: 4,
  status: 'locked',
  started_at: AT,
  locked_until: AT,
  closes_at: AT,
  restaurant: { id: id(2), slug: 'bella-casa', name: 'Bella Casa', currency: 'CAD' },
  table_label: '12',
  code: 'K7M3QP2AK7M3QP2A',
  me: id(11),
  host: id(11),
  members: [
    { id: id(11), first_name: 'Gita', seat: 0, status: 'in', ready: true },
    { id: id(12), first_name: null, seat: 1, status: 'left', ready: false },
    { id: id(13), first_name: 'Ines', seat: null, status: 'asking', ready: false },
  ],
  lines: [
    {
      id: id(21),
      member_id: id(11),
      for_everyone: true,
      has_note: true,
      line: { itemId: id(31), variantId: null, optionIds: [], quantity: 2, notes: null },
    },
  ],
  rounds: [
    {
      order_id: id(41),
      round: 1,
      daily_number: 12,
      status: 'ready',
      subtotal_cents: 5400,
      created_at: AT,
    },
  ],
  bill: {
    split: 'own',
    subtotal_cents: 5400,
    total_cents: null,
    parts: [
      { member_id: id(11), cents: 3000, paid_cents: 0 },
      { member_id: id(12), cents: 2400, paid_cents: 2400 },
    ],
  },
};
const place = { restaurant: group.restaurant, table_label: '12' };
const answered = { ok: true, group_id: id(1), status: 'in', ...place, group };
const order = {
  id: id(41),
  restaurant_id: id(2),
  daily_number: 12,
  status: 'new',
  channel: 'app',
  table_label: '12',
  notes: null,
  subtotal_cents: 2000,
  currency: 'CAD',
  cancel_reason: null,
  created_at: AT,
  updated_at: AT,
  group: {
    id: id(1),
    round: 1,
    me: id(11),
    host: id(11),
    my_cents: null,
    members: [{ id: id(11), first_name: 'Gita', seat: 0 }],
  },
  items: [
    {
      item_id: id(31),
      name_snapshot: 'Spaghetti',
      variant_snapshot: null,
      modifiers_snapshot: [],
      quantity: 1,
      unit_price_cents: 2000,
      line_total_cents: 2000,
      notes: null,
      has_note: true,
      member_id: id(12),
      for_everyone: false,
    },
  ],
};

describe('group orders', () => {
  it('a member reads the group, and everybody else their own status and where it is', () => {
    expect(Group.parse(group)).toEqual(group);
    expect(GroupResult.parse(answered)).toEqual(answered);
    const asking = { ok: true, group_id: id(1), status: 'asking', ...place, group: null };
    expect(GroupResult.parse(asking)).toEqual(asking);
  });

  it('an error says why, with the group for someone who is in it', () => {
    expect(GroupResult.parse({ ok: false, error: 'not_found' })).toEqual({
      ok: false,
      error: 'not_found',
    });
    const locked = { ...answered, ok: false, error: 'locked' };
    expect(GroupResult.parse(locked)).toEqual(locked);
    const soon = { ok: false, error: 'too_soon', retry_at: AT };
    expect(GroupResult.parse(soon)).toEqual(soon);
    expect(GroupResult.safeParse({ ok: false, error: 'nope' }).success).toBe(false);
  });

  it('checking and sending a round name the line that is in the way', () => {
    const issues = [
      { line_id: id(21), code: 'item_sold_out', until: AT },
      { line_id: null, code: 'restaurant_closed' },
    ];
    const check = {
      issues,
      lines: [{ line_id: id(21), unit_price_cents: 1000, line_total_cents: 2000 }],
      subtotal_cents: 2000,
    };
    expect(LockGroupResult.parse({ ...answered, check })).toEqual({ ...answered, check });
    const refused = { ...answered, ok: false, error: 'issues', issues };
    expect(SendGroupResult.parse(refused)).toEqual(refused);
    const sent = { ...answered, replayed: false, order };
    expect(SendGroupResult.parse(sent)).toEqual(sent);
  });

  it('reads the groups at a table and what Realtime sends', () => {
    expect(TableGroups.parse([{ id: id(1), started_at: AT }])).toHaveLength(1);
    expect(groupTopic(id(1))).toBe(`group:${id(1)}`);
    expect(GroupBroadcast.parse({ kind: 'changed', version: 13 }).kind).toBe('changed');
    const nudge = { kind: 'nudge', version: 13, member_ids: [id(12)] };
    expect(GroupBroadcast.parse(nudge)).toEqual(nudge);
  });
});
