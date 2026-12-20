import type { ReadDish } from './answer';
import type { ReadSection } from './merge';

/**
 * A spreadsheet whose columns speak for themselves ("Category", "Item", "Price") is a menu already:
 * code reads it, exactly and for nothing. Any other, with a price for each size or a column of
 * allergens, goes to Claude as text.
 */

export interface Sheet {
  name: string;
  rows: string[][];
}

const COLUMNS = {
  menu: ['menu', 'menu name'],
  section: ['category', 'section', 'group', 'menu section', 'menu category', 'catégorie'],
  name: [
    'name',
    'item',
    'item name',
    'dish',
    'dish name',
    'product',
    'product name',
    'title',
    'nom',
  ],
  description: ['description', 'item description', 'details', 'ingredients'],
  price: ['price', 'base price', 'item price', 'unit price', 'prix'],
  size: ['size', 'variant', 'variation', 'variation name', 'portion', 'format'],
  // Columns a till exports that say nothing to a guest.
  nothing: [
    'id',
    'item id',
    'sku',
    'code',
    'plu',
    'barcode',
    'gtin',
    'token',
    'tax',
    'taxable',
    'cost',
  ],
} as const;
type Column = keyof typeof COLUMNS;

const label = (cell: string) =>
  cell
    .toLocaleLowerCase('en')
    .replace(/[_\-*]+/g, ' ')
    .replace(/\(.*\)|[$€£:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function columnOf(cell: string): Column | undefined {
  const name = label(cell);
  return (Object.keys(COLUMNS) as Column[]).find((column) =>
    (COLUMNS[column] as readonly string[]).includes(name),
  );
}

/** Where each column is, when the first row names them all, or null when a person has to look. */
function readHeader(row: readonly string[]): Map<Column, number> | null {
  const found = new Map<Column, number>();
  for (const [index, cell] of row.entries()) {
    if (cell.trim() === '') continue;
    const column = columnOf(cell);
    if (column === undefined) return null;
    if (column === 'nothing') continue;
    if (found.has(column)) return null;
    found.set(column, index);
  }
  return found.has('name') && found.has('price') ? found : null;
}

const plainDish = (name: string, description: string, price: string): ReadDish => ({
  name,
  description,
  price,
  sizes: [],
  choices: [],
  diets: [],
  allergens: [],
  marks: [],
  portion: '',
  pairing: '',
  unsure: [],
});

function readTable(sheet: Sheet): ReadSection[] | null {
  const rows = sheet.rows.filter((row) => row.some((cell) => cell.trim() !== ''));
  const [first, ...rest] = rows;
  const header = first === undefined ? null : readHeader(first);
  if (header === null || rest.length === 0) return null;

  const sections = new Map<string, { section: ReadSection['section']; dishes: ReadDish[] }>();
  for (const row of rest) {
    const cell = (column: Column) => row[header.get(column) ?? -1]?.trim() ?? '';
    const name = cell('name');
    const price = cell('price');
    // A row with only a name may be a heading, and one with only a price belongs to something else.
    if (name === '' || price === '') return null;
    const menu = cell('menu');
    const sectionName = cell('section');
    const key = JSON.stringify([menu, sectionName]);
    const into = sections.get(key) ?? {
      section: { menu, name: sectionName, description: '', pages: [], dishes: 0 },
      dishes: [],
    };
    sections.set(key, into);
    const size = cell('size');
    const dish = into.dishes.at(-1);
    if (size !== '' && dish?.name === name) {
      dish.sizes.push({ name: size, price });
      dish.description ||= cell('description');
    } else {
      const made = plainDish(name, cell('description'), size === '' ? price : '');
      if (size !== '') made.sizes.push({ name: size, price });
      into.dishes.push(made);
      into.section.dishes += 1;
    }
  }
  return [...sections.values()].map((found) => ({ ...found, choicesForAll: [] }));
}

/** The menu in the sheets, or null when any of them needs Claude to make sense of it. */
export function readSheets(sheets: readonly Sheet[]): ReadSection[] | null {
  const read: ReadSection[] = [];
  for (const sheet of sheets) {
    const table = readTable(sheet);
    if (table === null) return null;
    read.push(...table);
  }
  return read.length === 0 ? null : read;
}

/** The sheets as text for Claude: one line a row, its cells apart by tabs. */
export function sheetText(sheets: readonly Sheet[]): string {
  return sheets
    .map(({ name, rows }) => {
      const lines = rows
        .map((row) =>
          row
            .map((cell) => cell.replace(/\s+/g, ' ').trim())
            .join('\t')
            .trimEnd(),
        )
        .filter((line) => line !== '');
      return [`Sheet: ${name}`, ...lines].join('\n');
    })
    .join('\n\n');
}
