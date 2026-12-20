import { MenuChoiceInput, MenuDishInput, ServingWindowInput } from '@tekmadev/abar-shared/schemas';
import { describe, expect, it } from 'vitest';

import { cleanMoney } from '@/lib/money';
import {
  CRUST,
  DIAVOLA,
  DRINKS_ID,
  ESPRESSO_DISH,
  fakeDraftDish,
  fakeDraftMenu,
  fakeReadyMenu,
  fakeTag,
  LUNCH,
  PIZZE_ID,
  TOPPINGS,
} from '@/test/menu-editor-fixture';

import {
  asGuestsSee,
  availabilityOf,
  canMoveDish,
  checkChoice,
  checkDish,
  checkTime,
  cleanExtra,
  confirmTags,
  dietConflicts,
  dishProblem,
  emptyOption,
  emptyTime,
  hasUnconfirmed,
  isChanged,
  isPrice,
  matchesSearch,
  menuAnswer,
  moveDish,
  moveSection,
  orderOf,
  publishBlocks,
  reviewBy,
  reviewQuestions,
  saysNothingOfAllergens,
  setTag,
  typedAsGuestsSee,
  typedChoice,
  typedDish,
  typedMoney,
  typedTime,
  usesOf,
  withAgreed,
} from './menu-flow';

const MARGHERITA = fakeDraftDish();
const EMPTY = typedDish(null, PIZZE_ID);
const named = { ...EMPTY, name: 'Marinara' };
const newIds = () => {
  let last = 0;
  return () => `6d1d2e3f-4a5b-4c6d-8e7f-${String((last += 1)).padStart(12, '0')}`;
};

describe('what the server answers', () => {
  it('is an answer too when the network fails', async () => {
    await expect(menuAnswer(Promise.resolve({ ok: true }))).resolves.toEqual({ ok: true });
    await expect(menuAnswer(Promise.reject(new Error('offline')))).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});

describe('a dish', () => {
  it.each([MARGHERITA, ESPRESSO_DISH])('comes back from its form as it went in: $name', (dish) => {
    const { dish: saved, problems } = checkDish(dish.id, typedDish(dish, PIZZE_ID));
    expect(problems).toEqual([]);
    expect(MenuDishInput.parse(saved)).toEqual({
      id: dish.id,
      section_id: PIZZE_ID,
      name: dish.name,
      description: dish.description,
      base_price_cents: dish.base_price_cents,
      badges: dish.badges,
      extras: dish.extras,
      variants: dish.variants,
      choice_ids: dish.choice_ids,
      tags: dish.tags.map(({ code, status, confirmed }) => ({ code, status, confirmed })),
    });
  });

  it('shows an amount as someone would type it', () => {
    expect([1850, 1800, 5, 0, null].map(typedMoney)).toEqual(['18.50', '18', '0.05', '0', '']);
    expect(['18', '0', '', '1000000'].map(isPrice)).toEqual([true, true, false, false]);
  });

  it('needs a name, and can wait for its price', () => {
    expect(checkDish(MARGHERITA.id, EMPTY).problems).toEqual(['name']);
    expect(checkDish(MARGHERITA.id, { ...named, name: '  Half   and half ' }).dish.name).toBe(
      'Half and half',
    );
    expect(checkDish(MARGHERITA.id, named)).toMatchObject({
      problems: [],
      dish: { base_price_cents: null },
    });
    expect(checkDish(MARGHERITA.id, { ...named, price: '1000000' }).problems).toEqual(['price']);
  });

  it('has sizes with a name and a price each, or no sizes', () => {
    const size = (id: string, name: string, price: string) => ({ id, name, price });
    const sized = (...sizes: ReturnType<typeof size>[]) =>
      checkDish(MARGHERITA.id, { ...named, price: '12', hasSizes: true, sizes });
    expect(sized(size('a', '', ''), size('b', ' ', '')).problems).toEqual(['sizesCount']);
    expect(sized(size('a', 'Small', '')).problems).toEqual(['sizes']);
    expect(sized(size('a', '', '9')).problems).toEqual(['sizes']);
    const { dish, problems } = sized(size('a', 'Small', '9'), size('b', 'Large', '14'));
    expect(problems).toEqual([]);
    // The price without sizes is not kept, the empty row is not a size, and one is the usual one.
    expect(dish.base_price_cents).toBeNull();
    expect(dish.variants).toEqual([
      { id: 'a', name: 'Small', price_cents: 900, is_default: true },
      { id: 'b', name: 'Large', price_cents: 1400, is_default: false },
    ]);
  });

  it('keeps how spicy it is as a badge and as a tag, which guests filter by', () => {
    expect(typedDish(DIAVOLA, PIZZE_ID).spice).toBe(2);
    const onlyTag = fakeDraftDish({ badges: [], tags: [fakeTag('spicy', 'other')] });
    expect(typedDish(onlyTag, PIZZE_ID).spice).toBe(2);
    const { dish } = checkDish(MARGHERITA.id, { ...named, spice: 3 });
    expect(dish.badges).toEqual(['spicy_level_3']);
    expect(dish.tags).toEqual([{ code: 'spicy', status: 'contains', confirmed: true }]);
    const mild = checkDish(DIAVOLA.id, { ...typedDish(DIAVOLA, PIZZE_ID), spice: 0 }).dish;
    expect(mild.badges).toEqual([]);
    expect(mild.tags.map(({ code }) => code)).toEqual(['gluten']);
  });

  it('limits calories and notes', () => {
    const check = (next: object) => checkDish(MARGHERITA.id, { ...named, ...next });
    expect(check({ calories: '10001' }).problems).toEqual(['calories']);
    expect(check({ notes: 'a\nb\nc\nd\ne\nf' }).problems).toEqual(['notes']);
    expect(check({ notes: 'a'.repeat(201) }).problems).toEqual(['notes']);
    expect(check({ calories: '650', notes: ' Raw egg \n\n', portion: ' 2 ' }).dish.extras).toEqual({
      calories: 650,
      notes: ['Raw egg'],
      portion: '2',
    });
  });

  it('cannot be good for a diet that what it contains rules out', () => {
    const tags = setTag(setTag({}, 'vegan', 'contains'), 'dairy', 'contains');
    expect(dietConflicts(tags)).toEqual([{ diet: 'vegan', allergens: ['dairy'] }]);
    expect(checkDish(MARGHERITA.id, { ...named, tags }).problems).toEqual(['diet']);
    expect(dietConflicts(setTag(tags, 'dairy', 'free_of'))).toEqual([]);
    expect(dietConflicts(setTag(tags, 'dairy', null))).toEqual([]);
  });

  it('keeps what the AI read apart until the owner agrees', () => {
    const { tags } = typedDish(DIAVOLA, PIZZE_ID);
    expect(hasUnconfirmed(tags)).toBe(true);
    expect(hasUnconfirmed(confirmTags(tags))).toBe(false);
    // Saying it again is agreeing with that one only.
    const one = setTag(tags, 'gluten', 'contains');
    expect(one.gluten?.confirmed).toBe(true);
    expect(one.spicy?.confirmed).toBe(false);
  });

  it('is shown as guests will get it: suggestions never reach them', () => {
    const suggested = asGuestsSee(DIAVOLA);
    expect(suggested.tags).toEqual([]);
    expect(suggested.allergens_unconfirmed).toBe(true);
    const typed = { ...typedDish(DIAVOLA, PIZZE_ID), price: '19', choiceIds: [CRUST.id, 'gone'] };
    const seen = typedAsGuestsSee(DIAVOLA.id, { ...typed, tags: confirmTags(typed.tags) });
    expect(seen).toMatchObject({
      base_price_cents: 1900,
      allergens_unconfirmed: false,
      tags: [{ code: 'gluten', kind: 'allergen', status: 'contains' }, { code: 'spicy' }],
    });
    expect(asGuestsSee(MARGHERITA, [CRUST]).modifier_groups).toEqual([CRUST]);
  });

  it('is on the menu, sold out until a time, or off it', () => {
    const now = new Date('2026-12-19T20:00:00Z');
    const until = (sold_out_until: string | null, is_available = true) =>
      availabilityOf({ is_available, sold_out_until }, now);
    expect(until(null)).toBe('available');
    expect(until('2026-12-20T10:00:00Z')).toBe('sold_out_today');
    expect(until('2026-12-19T10:00:00Z')).toBe('available');
    expect(until('2026-12-20T10:00:00Z', false)).toBe('unavailable');
  });

  it('knows whether anything was typed', () => {
    expect(isChanged(typedDish(MARGHERITA, PIZZE_ID), typedDish(MARGHERITA, PIZZE_ID))).toBe(false);
    expect(isChanged({ ...EMPTY, name: 'M' }, EMPTY)).toBe(true);
  });
});

describe('when a section is served', () => {
  it('comes back from its form as it went in', () => {
    const { window, problems } = checkTime(typedTime(LUNCH));
    expect(problems).toEqual([]);
    expect(ServingWindowInput.parse(window)).toMatchObject({
      name: 'Lunch',
      days: [1, 2, 3, 4, 5],
      start_time: '11:30',
      end_time: '15:00',
    });
  });

  it('needs a name, a day and two different times', () => {
    expect(checkTime({ ...emptyTime(LUNCH.id), days: [] }).problems).toEqual([
      'timeName',
      'days',
      'times',
    ]);
    const noon = { ...emptyTime(LUNCH.id), name: 'Noon', start: '12:00', end: '12:00' };
    expect(checkTime(noon).problems).toEqual(['times']);
    // Days go to the database in order, however they were picked.
    expect(checkTime({ ...noon, days: [5, 0], end: '01:00' })).toMatchObject({
      problems: [],
      window: { days: [0, 5] },
    });
  });
});

describe('a choice', () => {
  it.each([CRUST, TOPPINGS])('comes back from its form as it went in: $name', (choice) => {
    const { choice: saved, problems } = checkChoice(choice.id, typedChoice(choice, newIds()));
    expect(problems).toEqual([]);
    expect(MenuChoiceInput.parse(saved)).toEqual(choice);
  });

  it('names the usual rules, and leaves the others to be set', () => {
    const rule = (min_select: number, max_select: number | null, free_quantity = 0) =>
      typedChoice({ ...CRUST, min_select, max_select, free_quantity }, newIds()).rule;
    expect([rule(1, 1), rule(0, 1), rule(0, null), rule(2, 3), rule(1, null)]).toEqual([
      'one',
      'optionalOne',
      'many',
      'custom',
      'custom',
    ]);
    expect(rule(0, null, 1)).toBe('custom');
    const range = (which: 'one' | 'optionalOne' | 'many') => {
      const { choice } = checkChoice(CRUST.id, { ...typedChoice(CRUST, newIds()), rule: which });
      return [choice.min_select, choice.max_select];
    };
    expect([range('one'), range('optionalOne'), range('many')]).toEqual([
      [1, 1],
      [0, 1],
      [0, null],
    ]);
  });

  it('needs a name and options with a name each', () => {
    const blank = typedChoice(null, newIds());
    expect(blank.options).toHaveLength(2);
    expect(checkChoice(CRUST.id, blank).problems).toEqual(['name', 'optionsCount']);
    const options = [{ ...emptyOption('a'), extra: '2' }];
    expect(checkChoice(CRUST.id, { ...blank, name: 'Sauce', options }).problems).toEqual([
      'options',
    ]);
    const dear = [{ ...emptyOption('a'), name: 'Truffle', extra: '1000000' }];
    expect(checkChoice(CRUST.id, { ...blank, name: 'Sauce', options: dear }).problems).toEqual([
      'extra',
    ]);
  });

  it('refuses a number of picks nobody could make', () => {
    const typed = typedChoice(CRUST, newIds());
    const custom = (min: string, max: string, free = '') =>
      checkChoice(CRUST.id, { ...typed, rule: 'custom', min, max, free }).problems;
    expect(custom('1', '2')).toEqual([]);
    expect(custom('', '')).toEqual([]);
    expect(custom('2', '1')).toEqual(['range']);
    expect(custom('3', '')).toEqual(['range']);
    expect(custom('', '', '51')).toEqual(['range']);
  });

  it('takes a minus for an option that costs less', () => {
    expect(cleanExtra(' -1.50', cleanMoney)).toBe('-1.50');
    expect(cleanExtra('−2', cleanMoney)).toBe('-2');
    expect(cleanExtra('1-2', cleanMoney)).toBe('12');
    const extras = ['-1.50', '2', '-', '', '-0'].map((extra, index) => ({
      ...emptyOption(String(index)),
      name: 'Option',
      extra,
    }));
    const { choice } = checkChoice(CRUST.id, { ...typedChoice(CRUST, newIds()), options: extras });
    expect(choice.options.map((option) => option.price_delta_cents)).toEqual([-150, 200, 0, 0, 0]);
  });
});

describe('the whole menu', () => {
  const draft = fakeDraftMenu();

  it('says what stands between it and publishing', () => {
    expect(dishProblem(MARGHERITA)).toBeNull();
    expect(dishProblem(DIAVOLA)).toBe('noPrice');
    expect(dishProblem({ ...DIAVOLA, base_price_cents: 1900 })).toBe('needsReview');
    expect(publishBlocks(draft)).toEqual({ empty: false, noPrice: [DIAVOLA], needsReview: [] });
    expect(publishBlocks(fakeReadyMenu())).toEqual({ empty: false, noPrice: [], needsReview: [] });
    expect(publishBlocks({ ...draft, sections: [] }).empty).toBe(true);
    expect(saysNothingOfAllergens(ESPRESSO_DISH)).toBe(true);
    expect(saysNothingOfAllergens(MARGHERITA)).toBe(false);
  });

  it('knows how many dishes a choice is on', () => {
    expect([usesOf(draft, CRUST.id), usesOf(draft, TOPPINGS.id)]).toEqual([1, 0]);
  });

  it('finds a dish by words from its name and description, accents or not', () => {
    const cafe = fakeDraftDish({ name: 'Café crème', description: null });
    expect(matchesSearch(cafe, 'CAFE creme')).toBe(true);
    expect(matchesSearch(MARGHERITA, 'basil marg')).toBe(true);
    expect(matchesSearch(MARGHERITA, 'basil ham')).toBe(false);
  });

  it('moves sections, and dishes from one section into the next', () => {
    const order = orderOf(draft);
    expect(moveSection(order, DRINKS_ID, -1).map(({ id }) => id)).toEqual([DRINKS_ID, PIZZE_ID]);
    expect(moveSection(order, DRINKS_ID, 1)).toBe(order);
    expect(moveSection(order, 'gone', 1)).toBe(order);

    const down = moveDish(order, MARGHERITA.id, 1);
    expect(down[0]?.dishIds).toEqual([DIAVOLA.id, MARGHERITA.id]);
    const across = moveDish(down, MARGHERITA.id, 1);
    expect(across.map(({ dishIds }) => dishIds)).toEqual([
      [DIAVOLA.id],
      [MARGHERITA.id, ESPRESSO_DISH.id],
    ]);
    expect(moveDish(across, MARGHERITA.id, -1)).toEqual(down);
    expect(canMoveDish(order, MARGHERITA.id, -1)).toBe(false);
    expect(canMoveDish(order, ESPRESSO_DISH.id, 1)).toBe(false);
    expect(canMoveDish(order, 'gone', 1)).toBe(false);
  });
});

describe('dishes that were read from a file', () => {
  const read = { ...DIAVOLA, base_price_cents: 1900 };
  const vegan = fakeTag('vegan', 'diet', { source: 'ai', confirmed: false });
  const dairy = fakeTag('dairy', 'allergen', { source: 'ai', confirmed: false });

  it('ask about what was not sure, and for a price that is missing', () => {
    expect(reviewQuestions(MARGHERITA)).toEqual([]);
    expect(reviewQuestions({ ...read, review_reasons: ['name', 'price'] })).toEqual([
      'name',
      'price',
    ]);
    expect(reviewQuestions({ ...DIAVOLA, review_reasons: ['price', 'description'] })).toEqual([
      'noPrice',
      'description',
    ]);
    // A dish that only lacks a price, and one that nobody said why to look at.
    expect(reviewQuestions({ ...MARGHERITA, base_price_cents: null })).toEqual(['noPrice']);
    expect(reviewQuestions({ ...read, review_reasons: [] })).toEqual(['anything']);
  });

  it('are put right by a price, by agreeing, or on their own page', () => {
    expect(reviewBy(DIAVOLA)).toBe('price');
    expect(reviewBy(read)).toBe('price');
    expect(reviewBy({ ...read, review_reasons: ['name'] })).toBe('agree');
    // The prices of sizes are on the dish's page; agreeing is enough when they are right.
    expect(reviewBy({ ...ESPRESSO_DISH, needs_review: true, review_reasons: ['price'] })).toBe(
      'agree',
    );
    expect(reviewBy({ ...read, tags: [vegan, dairy] })).toBe('page');
  });

  it('leave the list at once, at the price that was typed', () => {
    const draft = fakeDraftMenu();
    const agreed = withAgreed(draft, { [DIAVOLA.id]: 2100 });
    expect(agreed.sections[0]?.items).toEqual([
      MARGHERITA,
      { ...DIAVOLA, needs_review: false, base_price_cents: 2100 },
    ]);
    const asItWas = withAgreed(
      { ...draft, sections: draft.sections.map((each) => ({ ...each, items: [read] })) },
      { [DIAVOLA.id]: null },
    );
    expect(asItWas.sections[0]?.items[0]).toMatchObject({
      needs_review: false,
      base_price_cents: 1900,
    });
  });
});
