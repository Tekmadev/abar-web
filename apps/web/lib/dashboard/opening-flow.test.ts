import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_GIFT_LENGTH, MAX_TABLES } from '@tekmadev/abar-shared/opening';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { describe, expect, it } from 'vitest';

import { FAKE_COUNTER, fakeGift, fakeOpening, fakeTables } from '@/test/opening-fixture';

import {
  cardContent,
  type CardRestaurant,
  checkGift,
  countOf,
  firstTables,
  giftOnCard,
  openingAnswer,
  openingParts,
  openingProblem,
  printedCodes,
  tableName,
  tablesProblem,
  type TypedGift,
  typedGift,
  typedTables,
} from './opening-flow';

describe('the names of tables', () => {
  it('counts the first ones', () => {
    expect(firstTables(3)).toEqual(['1', '2', '3']);
    expect(countOf(' 12 ', 200)).toBe(12);
    for (const typed of ['', '0', '201', '-1', '1.5', 'ten', '1e2']) {
      expect(countOf(typed, 200), typed).toBeNull();
    }
  });

  it('says "Table" before a number, and leaves a name alone', () => {
    expect(tableName('12')).toBe('Table 12');
    expect(tableName('12A')).toBe('Table 12A');
    expect(tableName('Patio 3')).toBe('Patio 3');
  });

  it('reads names between commas and on lines of their own', () => {
    expect(typedTables(' 13,14 ;Patio   1\n\nBar, patio 1')).toEqual({
      ok: true,
      labels: ['13', '14', 'Patio 1', 'Bar'],
    });
  });

  it.each([
    ['13-16', ['13', '14', '15', '16']],
    ['13 – 15', ['13', '14', '15']],
    ['Patio 1 to 3', ['Patio 1', 'Patio 2', 'Patio 3']],
    ['Patio 1 - patio 2', ['Patio 1', 'Patio 2']],
    ['Patio 1 - Bar 3', ['Patio 1 - Bar 3']],
    ['5-5', ['5-5']],
    ['9-3', ['9-3']],
  ])('reads a range: %s', (typed, labels) => {
    expect(typedTables(typed)).toEqual({ ok: true, labels });
  });

  it('says what is wrong with what was typed', () => {
    expect(typedTables(' , \n')).toEqual({ ok: false, error: 'names' });
    expect(typedTables('x'.repeat(60))).toEqual({ ok: false, error: 'nameLong' });
    expect(typedTables(`1-${String(MAX_TABLES + 1)}`)).toEqual({ ok: false, error: 'too_many' });
    expect(typedTables('1-9999')).toEqual({ ok: false, error: 'too_many' });
  });
});

describe('the welcome gift', () => {
  const typed = (changes: Partial<TypedGift> = {}): TypedGift => ({
    what: 'A free dessert',
    minSpend: '20',
    expiry: '14',
    dineIn: true,
    ...changes,
  });

  it('starts empty, or as it is saved', () => {
    expect(typedGift(null)).toEqual({ what: '', minSpend: '', expiry: '14', dineIn: true });
    expect(typedGift(fakeGift())).toEqual(typed());
    expect(typedGift(fakeGift({ min_spend_cents: 1250 })).minSpend).toBe('12.50');
  });

  it('becomes what is saved', () => {
    expect(checkGift(typed({ what: '  A free   dessert ', minSpend: '12.5' }))).toEqual({
      gift: {
        description: 'A free dessert',
        min_spend_cents: 1250,
        dine_in_only: true,
        expiry_days: 14,
      },
      problems: [],
    });
    expect(checkGift(typed({ minSpend: '' })).gift.min_spend_cents).toBeNull();
    expect(checkGift(typed({ minSpend: '0' })).gift.min_spend_cents).toBeNull();
  });

  it('names every field that needs another look, in order', () => {
    expect(checkGift(typed({ what: ' ', minSpend: '999999', expiry: '0' })).problems).toEqual([
      'what',
      'minSpend',
      'expiry',
    ]);
    expect(checkGift(typed({ what: 'x'.repeat(MAX_GIFT_LENGTH + 1) })).problems).toEqual(['what']);
  });
});

describe('the last look before opening', () => {
  const PLACE = { city: 'Toronto', region: 'ON' };
  const states = (parts: ReturnType<typeof openingParts>) =>
    Object.fromEntries(parts.map(({ key, state, action }) => [key, `${state}, ${action}`]));

  it('says what is missing and what can wait', () => {
    const parts = openingParts(fakeOpening({ needs: ['details', 'menu'] }), PLACE);
    expect(states(parts)).toEqual({
      details: 'missing, add',
      menu: 'missing, add',
      gift: 'optional, add',
      codes: 'optional, add',
    });
  });

  it('asks for a menu that is begun to be published', () => {
    const [, menu] = openingParts(fakeOpening({ has_draft_menu: true }), PLACE);
    expect(menu).toMatchObject({ state: 'missing', action: 'publish' });
    expect(menu?.detail).toBe(tStaff('setup.open.draftMenu'));
  });

  it('shows what there is', () => {
    const whole = fakeOpening({ needs: [], gift: fakeGift(), tables: fakeTables('1', '2') });
    const parts = openingParts(whole, PLACE);
    expect(new Set(parts.map(({ state }) => state))).toEqual(new Set(['done']));
    expect(parts.map(({ detail }) => detail)).toEqual([
      'Toronto, ON',
      tStaff('setup.open.menuReady'),
      'A free dessert',
      '2 tables',
    ]);
    const counterOnly = openingParts(fakeOpening({ counter: FAKE_COUNTER }), {
      city: 'Toronto',
      region: null,
    });
    expect(counterOnly[0]?.detail).toBe('Toronto');
    expect(counterOnly[3]?.detail).toBe(tStaff('setup.open.wholeRestaurant'));
  });
});

describe('what is on a card', () => {
  const BELLA: CardRestaurant = {
    name: 'Bella Casa',
    slug: 'bella-casa',
    hasLogo: true,
    theme: null,
    currency: 'CAD',
    takesOrders: true,
    gift: giftOnCard(fakeGift()),
  };

  it("has the table's own code, in the restaurant's colors", () => {
    expect(cardContent(BELLA, { label: '12', code: 'ABCD2345' })).toEqual({
      restaurant: 'Bella Casa',
      hasLogo: true,
      colors: { background: defaultTheme.headerBg, text: defaultTheme.onHeader },
      url: 'https://abar.food/q/ABCD2345',
      headline: tStaff('codesPage.card.scanGift'),
      gift: 'A free dessert',
      note: 'On your next visit, on bills of $20 or more',
      table: 'Table 12',
      link: 'or go to abar.food/q/ABCD2345',
    });
    const theme = { ...defaultTheme, headerBg: defaultTheme.onHeader };
    expect(cardContent({ ...BELLA, theme }, null).colors.background).toBe(defaultTheme.onHeader);
  });

  it("leads to the restaurant's page while there is no code", () => {
    const { url, table } = cardContent(BELLA, null);
    expect(url).toBe('https://abar.food/r/bella-casa');
    expect(table).toBeNull();
  });

  it('asks guests to scan for the menu without a gift, or while one is not typed yet', () => {
    const plain = { headline: tStaff('codesPage.card.scan'), gift: null, note: null };
    expect(cardContent({ ...BELLA, gift: giftOnCard(null) }, null)).toMatchObject(plain);
    const blank = { what: '  ', minSpendCents: null };
    expect(cardContent({ ...BELLA, gift: blank }, null)).toMatchObject(plain);
  });

  it('speaks of no order where Abar takes none', () => {
    const quebec = { ...BELLA, takesOrders: false };
    expect(cardContent(quebec, null)).toMatchObject({
      headline: 'Scan, join, get a gift',
      gift: 'A free dessert',
      note: 'On your next visit, on bills of $20 or more',
    });
    expect(cardContent({ ...quebec, gift: null }, null).headline).toBe('Scan to see the menu');
  });

  it('prints the tables that have a code, then the one for the whole restaurant', () => {
    const [first, second] = fakeTables('1', '2');
    if (first === undefined || second === undefined) throw new Error('There are two tables');
    const tables = [first, { ...second, code: null }];
    expect(printedCodes(fakeOpening({ tables }))).toEqual([{ label: '1', code: first.code }]);
    expect(printedCodes(fakeOpening({ tables, counter: FAKE_COUNTER }))).toEqual([
      { label: '1', code: first.code },
      { label: null, code: FAKE_COUNTER.code },
    ]);
  });
});

describe('what went wrong, in words', () => {
  it('has words for each problem', () => {
    expect(tablesProblem('name_taken')).toBe(tStaff('codesPage.errors.name_taken'));
    expect(tablesProblem('too_many')).toBe(
      tStaff('codesPage.errors.too_many', { max: MAX_TABLES }),
    );
    expect(tablesProblem('unavailable')).toBe(tStaff('codesPage.errors.failed'));
    expect(openingProblem('owner_only')).toBe(tStaff('setup.errors.ownerOnly'));
    expect(openingProblem('not_ready')).toBe(tStaff('setup.errors.notReady'));
    expect(openingProblem('not_found')).toBe(tStaff('setup.errors.notFound'));
    expect(openingProblem('signed_out')).toBe(tStaff('setup.errors.signedOut'));
    expect(openingProblem('invalid')).toBe(tStaff('setup.errors.failed'));
  });

  it('treats the network failing as an answer', async () => {
    const answer = { ok: true, opening: fakeOpening() } as const;
    await expect(openingAnswer(Promise.resolve(answer))).resolves.toEqual(answer);
    await expect(openingAnswer(Promise.reject(new Error('offline')))).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});
