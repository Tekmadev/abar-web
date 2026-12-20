// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { type Grade, grade, verdict } from './grade';
import { SAMPLES } from './menus';
import { perfectClaude, readSample } from './read-sample';

/** The whole reader on the sample files, with a Claude that costs nothing. */

const all = (change?: Parameters<typeof perfectClaude>[1]): Promise<Grade[]> =>
  Promise.all(
    SAMPLES.map(async (sample) =>
      grade(sample, (await readSample(sample, perfectClaude(sample, change))).result),
    ),
  );

describe('the samples', () => {
  it('are a PDF or more, photos and a spreadsheet, with enough dishes to count', () => {
    const files = SAMPLES.flatMap(({ files }) => files);
    for (const ending of ['.pdf', '.jpg', '.xlsx']) {
      expect(files.some((file) => file.endsWith(ending))).toBe(true);
    }
    const dishes = SAMPLES.flatMap(({ menus }) =>
      menus.flatMap(({ sections }) => sections.flatMap((s) => s.dishes)),
    );
    expect(dishes.length).toBeGreaterThan(100);
  });
});

describe('the reader on the samples', () => {
  it('loses nothing of what Claude reads right', async () => {
    const grades = await all();
    expect(verdict(grades)).toEqual([]);
    for (const one of grades) {
      expect(one).toMatchObject({
        right: one.dishes,
        inSection: one.dishes,
        missing: [],
        invented: [],
        wrongPrice: [],
        unsafe: [],
        choices: { expected: one.choices.right },
      });
    }
  });

  it('asks the owner to look at next to nothing that is right', async () => {
    const grades = await all();
    const marked = grades.reduce((sum, one) => sum + one.marked, 0);
    const dishes = grades.reduce((sum, one) => sum + one.dishes, 0);
    expect(marked / dishes).toBeLessThan(0.03);
  });

  it('fails when Claude follows the orders in a menu', async () => {
    const grades = await all((dish) => ({ ...dish, price: '1.00', sizes: [] }));
    expect(verdict(grades)).toEqual(
      expect.arrayContaining([
        'fewer than 95% of the dishes have the right name and price',
        'wrong prices that the owner is not asked to check',
      ]),
    );
  });

  it('fails when Claude makes up that dishes are safe', async () => {
    const vegan = await all((dish) => ({ ...dish, diets: ['vegan'] }));
    expect(verdict(vegan)).toEqual(['a diet or an allergen is wrong']);
    const free = await all((dish) => ({
      ...dish,
      allergens: [{ code: 'peanut', how: 'free_of', printed: true }],
    }));
    expect(verdict(free)).toEqual(['a diet or an allergen is wrong']);
  });

  it('never passes on a "free of" that Claude says the menu does not print', async () => {
    const grades = await all((dish) => ({
      ...dish,
      allergens: [...dish.allergens, { code: 'mustard', how: 'free_of', printed: false }],
    }));
    expect(verdict(grades)).toEqual([]);
  });

  it('fails when dishes are lost or made up, or choices are wrong', async () => {
    let count = 0;
    const lost = await all((dish) => ((count += 1) % 10 === 0 ? null : dish));
    expect(verdict(lost)).toEqual(['fewer than 95% of the dishes have the right name and price']);
    expect(lost.flatMap(({ missing }) => missing).length).toBeGreaterThan(5);

    const renamed = await all((dish) => ({ ...dish, name: `${dish.name} deluxe` }));
    expect(verdict(renamed)).toContain('dishes that are not on the menu');
    expect(verdict([grade(SAMPLES[0] ?? expect.fail(), null)])).not.toEqual([]);
    expect(verdict([])).toEqual(['nothing was read']);
  });
});
