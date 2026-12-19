import { describe, expect, it } from 'vitest';

import { fakeBoardGroup, fakeRound, GROUP_GUESTS } from '@/test/board-group-fixture';
import { fakeOrder } from '@/test/order-fixture';

import {
  boardClock,
  groupLeftCents,
  groupRoundsAndAge,
  guestNames,
  orderAge,
  ticketChoices,
  ticketGuest,
  ticketNumberAndAge,
  ticketRound,
  ticketTable,
} from './labels';

const CREATED = '2026-12-17T01:00:00Z';
const at = (minutes: number) => Date.parse(CREATED) + minutes * 60_000;

describe('the kitchen ticket words', () => {
  it('names the table, or says there is none', () => {
    expect(ticketTable(fakeOrder({ table_label: '12' }))).toBe('Table 12');
    expect(ticketTable(fakeOrder({ table_label: null }))).toBe('No table');
  });

  it('says how long ago an order came in', () => {
    expect(orderAge(CREATED, at(0))).toBe('just now');
    expect(orderAge(CREATED, at(0.9))).toBe('just now');
    expect(orderAge(CREATED, at(1))).toBe('1 min');
    expect(orderAge(CREATED, at(59))).toBe('59 min');
    expect(orderAge(CREATED, at(60))).toBe('1 hr');
    expect(orderAge(CREATED, at(150))).toBe('2 hr');
  });

  it('says "just now" when the board clock is behind the order', () => {
    expect(orderAge(CREATED, at(-3))).toBe('just now');
  });

  it('puts the order number with its age', () => {
    expect(ticketNumberAndAge(fakeOrder({ daily_number: 41, created_at: CREATED }), at(3))).toBe(
      '#41 · 3 min',
    );
  });

  it('lists the size and the choices, without the "With" a diner reads', () => {
    const [pizza, tiramisu] = fakeOrder().items;
    expect(pizza && ticketChoices(pizza)).toBe('Large, Mushrooms');
    expect(tiramisu && ticketChoices(tiramisu)).toBeNull();
  });

  it('tells the time in the restaurant’s time zone, with the weekday', () => {
    // 01:16 UTC on the 17th is 8:16 p.m. on Wednesday the 16th in Toronto.
    expect(boardClock(Date.parse('2026-12-17T01:16:00Z'), 'America/Toronto')).toBe(
      'Wednesday 8:16 p.m.',
    );
    expect(boardClock(Date.parse('2026-12-17T01:16:00Z'), 'Asia/Dhaka')).toBe('Thursday 7:16 a.m.');
  });
});

describe('the words of a group', () => {
  const named = (names: (string | null)[]) => [
    ...guestNames(
      names.map((first_name, seat) => ({ id: String(seat), first_name, seat })),
    ).values(),
  ];

  it('tells two guests with one name apart, in the order they came', () => {
    expect(named(['Maya', 'Sam', 'sam', 'Sam'])).toEqual(['Maya', 'Sam', 'sam 2', 'Sam 3']);
    // Whatever order they are read in.
    const late = { id: 'b', first_name: 'Sam', seat: 4 };
    const early = { id: 'a', first_name: 'Sam', seat: 1 };
    expect(guestNames([late, early]).get('a')).toBe('Sam');
    expect(guestNames([late, early]).get('b')).toBe('Sam 2');
  });

  it('calls someone whose account is gone a guest', () => {
    expect(named([null, null])).toEqual(['Guest', 'Guest 2']);
  });

  it('names the round and whom a dish is for', () => {
    const round = fakeRound();
    const names = guestNames(round.group?.members ?? []);
    expect(ticketRound(round)).toBe('Round 1 · 3 people');
    expect(round.items.map((item) => ticketGuest(item, names))).toEqual(['Sam 2', 'Everyone']);
    const alone = fakeOrder();
    expect(ticketRound(alone)).toBeNull();
    expect(alone.items.map((item) => ticketGuest(item, names))).toEqual([null, null]);
  });

  it('counts the rounds that stand, and what is left to pay', () => {
    const group = fakeBoardGroup();
    expect(groupRoundsAndAge(group, Date.parse(group.started_at) + 42 * 60_000)).toBe(
      '1 round · 42 min',
    );
    expect(groupLeftCents(group)).toBe(4600);
    // A part that shrank after it was paid does not take from what the others owe.
    const parts = [
      { member_id: GROUP_GUESTS.maya, cents: 1000, paid_cents: 2400 },
      { member_id: GROUP_GUESTS.sam, cents: 2200, paid_cents: 0 },
    ];
    expect(groupLeftCents({ ...group, bill: { ...group.bill, parts } })).toBe(2200);
  });
});
