/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { orderClaimPath, orderPath, readOrderClaimPath, readOrderNotes } from './paths';

const ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

describe("an order's page", () => {
  it('says in its address what just happened, and reads it back', () => {
    const page = `/r/bella-casa/order/${ID}`;
    expect(orderPath('bella-casa', ID)).toBe(page);
    expect(orderPath('bella-casa', ID, { fresh: true })).toBe(`${page}?new=1`);
    const notes = { fresh: false, claim: 'claimed', googleLinked: false } as const;
    const path = orderPath('bella-casa', ID, notes);
    expect(path).toBe(`${page}?claim=claimed&google=not_linked`);
    const query = Object.fromEntries(new URL(path, 'https://abar.food').searchParams);
    expect(readOrderNotes(query)).toEqual(notes);
  });

  it('reads nothing into an address someone typed', () => {
    expect(readOrderNotes({ new: ['1', '1'], claim: 'free', google: '1' })).toEqual({
      fresh: false,
      claim: null,
      googleLinked: null,
    });
  });
});

it('knows a sign-up page of this site, and nothing else', () => {
  const path = orderClaimPath('bella-casa', ID);
  expect(path).toBe(`/r/bella-casa/order/${ID}/claim`);
  expect(readOrderClaimPath(path)).toBe(path);
  for (const other of [`/r/bella-casa/order/${ID}`, '/r/bella-casa', `/r/B!/order/${ID}/claim`]) {
    expect(readOrderClaimPath(other)).toBeNull();
  }
});
