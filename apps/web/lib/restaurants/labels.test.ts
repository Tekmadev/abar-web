import { t } from '@tekmadev/abar-shared/copy';
import {
  dinerTags,
  findItem,
  initialSelection,
  selectVariant,
  toggleOption,
} from '@tekmadev/abar-shared/rules';
import type { MenuItem, MenuModifierGroup } from '@tekmadev/abar-shared/schemas';
import { describe, expect, it, vi } from 'vitest';

import { seedMenu, seedProfile } from '@/test/restaurant-fixture';

import {
  dishFacts,
  dishFactsSpoken,
  estimateCents,
  formatMoney,
  groupHint,
  hasAllergenInfo,
  issueText,
  mediaUrl,
  openingLine,
  optionPrice,
  priceText,
  restaurantSubtitle,
  servedBetween,
  stateText,
  timeOfDay,
} from './labels';

// Settable per test: the Supabase URL can be missing.
const env = vi.hoisted((): { NEXT_PUBLIC_SUPABASE_URL: string | undefined } => ({
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
}));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const menu = seedMenu('bella-casa');

function item(name: string): MenuItem {
  for (const entry of menu.menus) {
    for (const section of entry.sections) {
      const found = section.items.find((candidate) => candidate.name === name);
      if (found) return found;
    }
  }
  throw new Error(`No ${name} on the menu.`);
}

function group(overrides: Partial<MenuModifierGroup>): MenuModifierGroup {
  return {
    id: 'g',
    name: 'Extras',
    min_select: 0,
    max_select: null,
    free_quantity: 0,
    options: [],
    ...overrides,
  };
}

describe('dishFacts', () => {
  const plain = { ...item('Tiramisu'), badges: [] };

  it('joins allergens into sentences, warnings apart from claims', () => {
    const facts = dishFacts(plain, [
      { kind: 'allergen', code: 'gluten', status: 'contains' },
      { kind: 'allergen', code: 'tree_nut', status: 'contains' },
      { kind: 'allergen', code: 'egg', status: 'contains' },
      { kind: 'allergen', code: 'sesame', status: 'may_contain' },
      { kind: 'allergen', code: 'dairy', status: 'free_of' },
      { kind: 'diet', code: 'vegan' },
    ]);
    expect(facts.warnings).toEqual([
      t('tagStatus.contains', { tag: 'gluten, tree nuts and egg' }),
      t('tagStatus.may_contain', { tag: 'sesame' }),
    ]);
    expect(facts.claims).toEqual([t('tags.vegan'), t('tagStatus.free_of', { tag: 'dairy' })]);
    expect(facts.ask).toEqual([]);
  });

  it('never lets an unconfirmed dish read as safe, and says to ask', () => {
    const facts = dishFacts(plain, [
      { kind: 'askStaff' },
      { kind: 'askAbout', code: 'peanut' },
      { kind: 'askAbout', code: 'soy' },
      { kind: 'allergen', code: 'shellfish', status: 'contains' },
    ]);
    expect(facts.ask).toEqual([
      t('safety.askStaff'),
      t('tagStatus.ask_staff', { tag: 'peanuts and soy' }),
    ]);
    expect(facts.warnings).toEqual([t('tagStatus.contains', { tag: 'shellfish' })]);
    expect(facts.claims).toEqual([]);
  });

  it('says how spicy a dish is once, from its level or else its tag', () => {
    const penne = item("Penne all'arrabbiata");
    const facts = dishFacts(penne, dinerTags(penne));
    expect(facts.spice).toBe(t('badges.spicy_level_2'));
    // Penne has both the level and the `spicy` tag: "Spicy" is said once, not twice.
    expect(facts.notes).toEqual([]);
    expect(dishFactsSpoken(facts, null).filter((part) => part === facts.spice)).toHaveLength(1);
    expect(dishFacts(plain, [{ kind: 'other', code: 'spicy' }]).spice).toBe(t('tags.spicy'));
    expect(dishFacts(plain, []).spice).toBeUndefined();
  });

  it('shows a badge, except "Popular" inside the Popular section', () => {
    const calamari = item('Calamari fritti');
    expect(dishFacts(calamari, []).badge?.label).toBe(t('badges.popular'));
    expect(dishFacts(calamari, [], { hideBadge: 'popular' }).badge).toBeUndefined();
    const both = { ...calamari, badges: ['popular', 'chef_pick'] as MenuItem['badges'] };
    expect(dishFacts(both, [], { hideBadge: 'popular' }).badge?.label).toBe(t('badges.chef_pick'));
    expect(dishFacts(item('Bruschetta al pomodoro'), []).badge).toBeUndefined();
  });

  it('reads everything in the order a row draws it', () => {
    const facts = dishFacts({ ...plain, badges: ['new', 'spicy_level_1'] }, [
      { kind: 'diet', code: 'vegan' },
      { kind: 'allergen', code: 'soy', status: 'contains' },
      { kind: 'askStaff' },
    ]);
    expect(dishFactsSpoken(facts, t('app.restaurant.soldOut'))).toEqual([
      t('badges.new'),
      t('tags.vegan'),
      t('badges.spicy_level_1'),
      t('app.restaurant.soldOut'),
      t('tagStatus.contains', { tag: 'soy' }),
      t('safety.askStaff'),
    ]);
  });

  it('asks for the allergen notice whenever a tag is about allergens or diets', () => {
    expect(hasAllergenInfo([{ kind: 'other', code: 'spicy' }])).toBe(false);
    expect(hasAllergenInfo([{ kind: 'askStaff' }])).toBe(true);
    expect(hasAllergenInfo([{ kind: 'diet', code: 'vegan' }])).toBe(true);
  });
});

describe('money', () => {
  it('drops .00 on menu rows only, and shows the restaurant currency as a plain $', () => {
    expect(formatMoney(1600, 'CAD', true)).toBe('$16');
    expect(formatMoney(1650, 'CAD', true)).toBe('$16.50');
    expect(formatMoney(1600, 'CAD')).toBe('$16.00');
    expect(formatMoney(1600, 'USD')).toBe('$16.00');
  });

  it('writes prices, "from" prices and no price', () => {
    expect(priceText({ kind: 'fixed', cents: 1800 }, 'CAD')).toBe('$18');
    expect(priceText({ kind: 'from', cents: 1300 }, 'CAD')).toBe(
      t('app.restaurant.priceFrom', { price: '$13' }),
    );
    expect(priceText({ kind: 'none' }, 'CAD')).toBe('');
  });

  it('prices options: extra, taken off, or free', () => {
    expect(optionPrice(250, 'CAD')).toBe(t('app.item.optionPrice', { price: '$2.50' }));
    expect(optionPrice(-100, 'CAD')).toBe('-$1.00');
    expect(optionPrice(0, 'CAD')).toBeUndefined();
  });

  it('estimates the price while required picks are missing', () => {
    const spaghetti = item('Spaghetti al pomodoro');
    const full = spaghetti.variants.find((variant) => variant.name === 'Full');
    const swap = spaghetti.modifier_groups[0];
    const glutenFree = swap?.options[0];
    if (!full || !swap || !glutenFree) throw new Error('The seed changed.');
    let selection = selectVariant(initialSelection(spaghetti), full.id);
    selection = toggleOption(swap, selection, glutenFree.id);
    expect(estimateCents(spaghetti, { ...selection, quantity: 2 })).toBe((1900 + 300) * 2);
    expect(estimateCents(item('Tiramisu'), initialSelection(item('Tiramisu')))).toBe(1000);
    expect(
      estimateCents(
        { ...item('Tiramisu'), base_price_cents: null },
        initialSelection(item('Tiramisu')),
      ),
    ).toBe(0);
  });
});

describe('dish words', () => {
  it('says why a dish cannot be added', () => {
    expect(stateText('available')).toBeNull();
    expect(stateText('soldOut')).toBe(t('app.restaurant.soldOut'));
    expect(stateText('notServedNow')).toBe(t('app.restaurant.notServedNow'));
    expect(stateText('unavailable')).toBe(t('app.restaurant.unavailable'));
    expect(stateText('noPrice')).toBe(t('app.restaurant.unavailable'));
  });

  it('builds photo URLs from the Supabase address, and none without it', () => {
    expect(mediaUrl('r/1/items/2', 'card')).toBe(
      'https://example.supabase.co/storage/v1/object/public/restaurant-media/r/1/items/2/card.webp',
    );
    expect(mediaUrl(null, 'card')).toBeNull();
    env.NEXT_PUBLIC_SUPABASE_URL = undefined;
    expect(mediaUrl('r/1/items/2', 'card')).toBeNull();
    env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  });

  it('explains what is wrong with the picks', () => {
    expect(issueText({ code: 'too_few_options', groupId: 'g', min: 1, selected: 0 })).toBe(
      'Choose at least 1 option.',
    );
    expect(issueText({ code: 'too_many_options', groupId: 'g', max: 2, selected: 3 })).toBe(
      'Choose up to 2 options.',
    );
    expect(issueText({ code: 'variant_required' })).toBe(t('cartIssue.variant_required'));
    expect(issueText({ code: 'not_available_now', section: 'Pranzo' })).toBe(
      t('cartIssue.not_available_now', { section: 'Pranzo' }),
    );
  });

  it('hints how many options to pick', () => {
    expect(groupHint(group({ max_select: 1, min_select: 1 }))).toBe(t('app.item.chooseOne'));
    expect(groupHint(group({ min_select: 1, max_select: 3 }))).toBe(
      t('app.item.chooseRange', { min: 1, max: 3 }),
    );
    expect(groupHint(group({ max_select: 4, free_quantity: 1 }))).toContain(' · ');
    expect(groupHint(group({ min_select: 2 }))).toBeDefined();
    expect(groupHint(group({}))).toBeUndefined();
  });
});

describe('opening hours', () => {
  const bella = seedProfile('bella-casa');

  it('says until when the restaurant is open, or when it opens next', () => {
    // Tuesday 15 December 2026, 1 p.m. in Toronto (18:00 UTC): open until 10 p.m.
    expect(openingLine(bella, new Date('2026-12-15T18:00:00Z'))).toBe(
      t('app.restaurant.openUntil', { time: '10 p.m.' }),
    );
    // Tuesday, 2 a.m.: opens at 11:30 the same day.
    expect(openingLine(bella, new Date('2026-12-15T07:00:00Z'))).toBe(
      `${t('app.restaurant.closedNow')} · ${t('app.restaurant.opensAt', { time: '11:30 a.m.' })}`,
    );
    // Monday 14 December, 2 p.m.: closed all day, opens Tuesday.
    expect(openingLine(bella, new Date('2026-12-14T19:00:00Z'))).toContain('Tuesday');
    expect(openingLine({ ...bella, hours: [] }, new Date('2026-12-15T18:00:00Z'))).toBeNull();
  });

  it('puts cuisine, hours and dine-in under the name', () => {
    const now = new Date('2026-12-15T18:00:00Z');
    expect(restaurantSubtitle(bella, now)).toBe(
      [
        'Italian',
        t('app.restaurant.openUntil', { time: '10 p.m.' }),
        t('app.restaurant.dineIn'),
      ].join(' · '),
    );
    expect(
      restaurantSubtitle(
        { ...bella, cuisine: null, hours: [], ordering_mode: 'loyalty_only' },
        now,
      ),
    ).toBe('');
  });

  it('writes times from the copy, the same in every browser', () => {
    expect(timeOfDay(0)).toBe('12 a.m.');
    expect(timeOfDay(9 * 60 + 5)).toBe('9:05 a.m.');
    expect(timeOfDay(11 * 60 + 30)).toBe('11:30 a.m.');
    expect(timeOfDay(12 * 60)).toBe('12 p.m.');
    expect(timeOfDay(22 * 60)).toBe('10 p.m.');
    expect(timeOfDay(23 * 60 + 59)).toBe('11:59 p.m.');
    // Midnight at the end of the day, as hours can say.
    expect(timeOfDay(24 * 60)).toBe('12 a.m.');
    // Not the engine's locale data, which Safari writes as "10 PM".
    const toLocale = vi.spyOn(Intl, 'DateTimeFormat');
    timeOfDay(22 * 60);
    expect(toLocale).not.toHaveBeenCalled();
    toLocale.mockRestore();
  });

  it('writes when a section is served', () => {
    expect(servedBetween('11:30', '15:00')).toBe(
      t('app.restaurant.servedBetween', { start: '11:30 a.m.', end: '3 p.m.' }),
    );
  });
});

describe('the seed', () => {
  it('has the dishes these tests read', () => {
    expect(findItem(menu, item('Margherita').id)).toBeDefined();
  });
});
