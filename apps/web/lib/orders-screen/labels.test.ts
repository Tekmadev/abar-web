import { describe, expect, it } from 'vitest';

import { fakeOrder } from '@/test/order-fixture';

import { boardClock, orderAge, ticketChoices, ticketNumberAndAge, ticketTable } from './labels';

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
