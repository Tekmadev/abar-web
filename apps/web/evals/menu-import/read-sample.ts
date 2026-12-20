import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import type { MenuImportError, MenuImportResult } from '@tekmadev/abar-shared/schemas';

import type { Answer, OutlineSection, ReadChoice, ReadDish } from '@/lib/menu-import/answer';
import type { Ask } from '@/lib/menu-import/claude';
import { readImport } from '@/lib/menu-import/read';
import type { ImportCost, ImportStore } from '@/lib/menu-import/store';

import type { SampleChoice, SampleDish, SampleMenu } from './menus';

/** Runs the real reader on a sample menu, with the database and storage in memory. */

const ID = '00000000-0000-4000-8000-000000000001';

export interface SampleRead {
  result: MenuImportResult | null;
  error: MenuImportError | null;
  cost: ImportCost;
  /** What went wrong on the way, such as an answer that could not be used. */
  failures: string[];
}

export async function readSample(sample: SampleMenu, ask: Ask): Promise<SampleRead> {
  const read: SampleRead = {
    result: null,
    error: null,
    cost: { model: null, cents: 0, durationMs: 0 },
    failures: [],
  };
  const unused = () => Promise.reject(new Error('Not part of reading'));
  const store: ImportStore = {
    lease: () =>
      Promise.resolve({
        id: ID,
        restaurant_id: ID,
        currency: 'CAD',
        files: [...sample.files],
        file_names: [...sample.files],
        created_at: new Date().toISOString(),
        parts: [],
      }),
    hold: () => Promise.resolve(true),
    release: () => {
      read.failures.push('It took longer than one server has');
      return Promise.resolve();
    },
    saveParts: () => Promise.resolve(),
    finish: (_, result, cost) => {
      Object.assign(read, { result, cost });
      return Promise.resolve();
    },
    fail: (_, error, cost) => {
      Object.assign(read, { error, cost });
      return Promise.resolve();
    },
    download: (name) => readFile(fileURLToPath(new URL(`./samples/${name}`, import.meta.url))),
    uploadUrl: unused,
    oldFiles: unused,
    deleteFiles: unused,
    forgetFiles: unused,
  };
  await readImport(ID, {
    store,
    ask,
    reportError: (error) => {
      read.failures.push(error instanceof Error ? error.message : 'Unknown');
      return Promise.resolve();
    },
    timeLimitMs: 270_000,
  });
  return read;
}

// A Claude that reads a sample without a mistake, for the tests that cost nothing.

const printed = (cents: number) => (cents / 100).toFixed(2);

const choiceOf = ({ name, atLeast, atMost, options }: SampleChoice): ReadChoice => ({
  name,
  at_least: atLeast,
  at_most: atMost ?? 0,
  options: options.map(([option, cents]) => ({
    name: option,
    extra: cents === 0 ? '' : `+${printed(cents)}`,
  })),
});

const HEAT = { 1: 'mild', 2: 'medium', 3: 'hot' } as const;

export const dishOf = (dish: SampleDish): ReadDish => ({
  name: dish.name,
  description: dish.description ?? '',
  price:
    dish.sizes !== undefined ? '' : typeof dish.price === 'number' ? printed(dish.price) : 'P.M.',
  sizes: (dish.sizes ?? []).map(([name, cents]) => ({ name, price: printed(cents) })),
  choices: (dish.choices ?? []).map(choiceOf),
  diets: [...(dish.diets ?? [])],
  allergens: (dish.contains ?? []).map((code) => ({ code, how: 'contains', printed: true })),
  marks: dish.chilies === undefined ? [] : [HEAT[dish.chilies]],
  portion: '',
  pairing: '',
  unsure: [],
});

/** What Claude would answer to each question; `change` makes it worse. */
export function perfectClaude(
  sample: SampleMenu,
  change: (dish: ReadDish) => ReadDish | null = (dish) => dish,
): Ask {
  const sections = sample.menus.flatMap((menu) =>
    menu.sections.map((section) => ({ menu: menu.name, section })),
  );
  return (_, question) => {
    const answer: Answer = { is_menu: true, outline: [], sections: [], notes: [] };
    if (question.startsWith('Give the outline')) {
      answer.outline = sections.map(({ menu, section }): OutlineSection => ({
        menu: sample.menus.length > 1 ? menu : '',
        name: section.name,
        description: section.description ?? '',
        pages: [1],
        dishes: section.dishes.length,
      }));
    } else {
      answer.sections = [...question.matchAll(/^Section (\d+):/gm)].flatMap(([, number]) => {
        const section = sections[Number(number) - 1]?.section;
        if (section === undefined) return [];
        return {
          number: Number(number),
          choices_for_all: (section.choicesForAll ?? []).map(choiceOf),
          dishes: section.dishes.map(dishOf).flatMap((dish) => change(dish) ?? []),
        };
      });
    }
    return Promise.resolve({
      json: JSON.stringify(answer),
      ended: 'end',
      model: 'perfect',
      usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
    });
  };
}
