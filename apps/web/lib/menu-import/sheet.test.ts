import { describe, expect, it } from 'vitest';

import { readSheets, sheetText } from './sheet';

const sheet = (rows: string[][], name = 'Menu') => ({ name, rows });

describe('a spreadsheet that code can read', () => {
  it('gives its sections and dishes in order', () => {
    const read = readSheets([
      sheet([
        ['Category', 'Item Name', 'Description', 'Price ($)', 'SKU'],
        ['Starters', 'Soup', 'Of the day', '8', '001'],
        ['Mains', 'Burger', '', '17.50', '002'],
        ['', '', '', '', ''],
        ['Starters', 'Salad', 'Green', '9', '003'],
      ]),
    ]);
    expect(
      read?.map(({ section, dishes }) => [
        section.name,
        section.dishes,
        dishes.map(({ name, price, description }) => [name, price, description]),
      ]),
    ).toEqual([
      [
        'Starters',
        2,
        [
          ['Soup', '8', 'Of the day'],
          ['Salad', '9', 'Green'],
        ],
      ],
      ['Mains', 1, [['Burger', '17.50', '']]],
    ]);
  });

  it('puts the sizes of a dish together and its menus apart', () => {
    const read = readSheets([
      sheet([
        ['Menu', 'Section', 'Name', 'Size', 'Price', 'Description'],
        ['Dinner', 'Pizza', 'Margherita', 'Small', '12', ''],
        ['Dinner', 'Pizza', 'Margherita', 'Large', '18', 'Tomato and basil'],
        ['Dinner', 'Pizza', 'Focaccia', '', '7', ''],
        ['Lunch', 'Pizza', 'Margherita', 'Small', '10', ''],
      ]),
    ]);
    expect(read).toHaveLength(2);
    expect(read?.[0]?.section).toMatchObject({ menu: 'Dinner', dishes: 2 });
    expect(read?.[0]?.dishes[0]).toMatchObject({
      name: 'Margherita',
      price: '',
      description: 'Tomato and basil',
      sizes: [
        { name: 'Small', price: '12' },
        { name: 'Large', price: '18' },
      ],
    });
    expect(read?.[0]?.dishes[1]).toMatchObject({ name: 'Focaccia', price: '7', sizes: [] });
    expect(read?.[1]?.section.menu).toBe('Lunch');
  });

  it.each([
    [
      'a column it does not know',
      [
        ['Item', 'Price', 'Allergens'],
        ['Soup', '8', 'dairy'],
      ],
    ],
    [
      'a price for each size',
      [
        ['Item', 'Small', 'Large'],
        ['Soup', '8', '11'],
      ],
    ],
    [
      'the same column twice',
      [
        ['Item', 'Price', 'Price'],
        ['Soup', '8', '11'],
      ],
    ],
    [
      'a heading between the dishes',
      [
        ['Item', 'Price'],
        ['STARTERS', ''],
        ['Soup', '8'],
      ],
    ],
    [
      'a price without a dish',
      [
        ['Item', 'Price'],
        ['', '8'],
      ],
    ],
    [
      'no header',
      [
        ['Soup', '8'],
        ['Salad', '9'],
      ],
    ],
    ['nothing under its header', [['Item', 'Price']]],
    ['nothing', []],
  ])('leaves %s to Claude', (_, rows) => {
    expect(readSheets([sheet(rows)])).toBeNull();
  });

  it('leaves all of it to Claude when one sheet needs a look', () => {
    const good = sheet([
      ['Item', 'Price'],
      ['Soup', '8'],
    ]);
    expect(readSheets([good, sheet([['Our hours']], 'Info')])).toBeNull();
    expect(readSheets([good])).toHaveLength(1);
    expect(readSheets([])).toBeNull();
  });
});

describe('a spreadsheet as text', () => {
  it('has a line for each row and tabs between the cells', () => {
    expect(
      sheetText([
        sheet([
          ['Pizza', 'S', 'L', ''],
          ['Margherita\nclassic', '12', '18', ''],
          ['', '', '', ''],
        ]),
        sheet([['Wine', '', '9']], 'Drinks'),
      ]),
    ).toBe('Sheet: Menu\nPizza\tS\tL\nMargherita classic\t12\t18\n\nSheet: Drinks\nWine\t\t9');
  });
});
