import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { newIdempotencyKey, orderIssueText, orderProblems } from './problems';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('orderIssueText', () => {
  it('says each problem in the cart words, with its details', () => {
    expect(orderIssueText({ line: 0, code: 'item_sold_out' })).toBe(t('cartIssue.item_sold_out'));
    expect(orderIssueText({ line: 0, code: 'too_few_options', min: 2 })).toBe(
      tPlural('cartIssue.too_few_options', 2),
    );
    expect(orderIssueText({ line: 0, code: 'too_many_options', max: 1 })).toBe(
      tPlural('cartIssue.too_many_options', 1),
    );
    expect(orderIssueText({ line: 1, code: 'not_available_now', section: 'Pranzo' })).toBe(
      t('cartIssue.not_available_now', { section: 'Pranzo' }),
    );
    expect(orderIssueText({ line: -1, code: 'restaurant_closed' })).toBe(
      t('cartIssue.restaurant_closed'),
    );
  });
});

describe('orderProblems', () => {
  it('puts each problem where the diner fixes it', () => {
    const problems = orderProblems(
      [
        { line: 0, code: 'item_sold_out' },
        // Only a line's first problem shows.
        { line: 0, code: 'option_unavailable' },
        { line: 1, code: 'variant_required' },
        { line: -1, code: 'table_required' },
        { line: -1, code: 'restaurant_closed' },
        { line: -1, code: 'restaurant_closed' },
        // A line the sheet no longer has counts for the whole order.
        { line: 5, code: 'item_not_found' },
      ],
      ['a', 'b'],
    );
    expect([...problems.lines]).toEqual([
      ['a', t('cartIssue.item_sold_out')],
      ['b', t('cartIssue.variant_required')],
    ]);
    expect(problems.table).toBe(t('cartIssue.table_required'));
    expect(problems.order).toEqual([
      t('cartIssue.restaurant_closed'),
      t('cartIssue.item_not_found'),
    ]);
  });

  it('keeps the first table problem', () => {
    const problems = orderProblems(
      [
        { line: -1, code: 'table_not_found' },
        { line: -1, code: 'table_required' },
      ],
      [],
    );
    expect(problems.table).toBe(t('cartIssue.table_not_found'));
    expect(problems.order).toEqual([]);
  });
});

describe('newIdempotencyKey', () => {
  it('makes a new version 4 UUID each time', () => {
    const first = newIdempotencyKey();
    expect(first).toMatch(UUID_V4);
    expect(newIdempotencyKey()).not.toBe(first);
  });

  it('makes one without crypto.randomUUID, as on a page that is not secure', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint8Array) => real.getRandomValues(array),
    });
    expect(newIdempotencyKey()).toMatch(UUID_V4);
  });
});
