import type {
  DraftChoice,
  DraftDish,
  DraftDishTag,
  DraftMenu,
  ManagedMenu,
  ServingWindow,
} from '@tekmadev/abar-shared/schemas';

/** A fictional menu as its owner edits it (Bella Casa, 26 dishes shorter). */

const id = (last: number) => `5c1d2e3f-4a5b-4c6d-8e7f-${String(last).padStart(12, '0')}`;

export const CRUST: DraftChoice = {
  id: id(301),
  name: 'Choose a crust',
  min_select: 1,
  max_select: 1,
  free_quantity: 0,
  options: [
    { id: id(311), name: 'Classic', price_delta_cents: 0, is_default: true, is_available: true },
    {
      id: id(312),
      name: 'Gluten-free',
      price_delta_cents: 300,
      is_default: false,
      is_available: true,
    },
  ],
};
export const TOPPINGS: DraftChoice = {
  id: id(302),
  name: 'Extra toppings',
  min_select: 0,
  max_select: 4,
  free_quantity: 1,
  options: [
    { id: id(321), name: 'Olives', price_delta_cents: 150, is_default: false, is_available: true },
    {
      id: id(322),
      name: 'No cheese',
      price_delta_cents: -100,
      is_default: false,
      is_available: false,
    },
  ],
};

export const fakeTag = (
  code: DraftDishTag['code'],
  kind: DraftDishTag['kind'],
  fields: Partial<DraftDishTag> = {},
): DraftDishTag => ({
  code,
  kind,
  status: 'contains',
  source: 'owner',
  confirmed: true,
  ...fields,
});

export const fakeDraftDish = (fields: Partial<DraftDish> = {}): DraftDish => ({
  id: id(101),
  live_item_id: id(901),
  name: 'Margherita',
  description: 'Tomato, fior di latte and basil.',
  base_price_cents: 1850,
  photo_path: null,
  is_available: true,
  sold_out_until: null,
  badges: ['popular'],
  extras: {},
  needs_review: false,
  review_reasons: [],
  ai_confidence: null,
  variants: [],
  choice_ids: [CRUST.id],
  tags: [fakeTag('gluten', 'allergen'), fakeTag('vegetarian', 'diet')],
  ...fields,
});

/** Read from a file by the AI: its allergens are suggestions until the owner agrees. */
export const DIAVOLA = fakeDraftDish({
  id: id(102),
  live_item_id: null,
  name: 'Diavola',
  description: 'Spicy salami and chili oil.',
  base_price_cents: null,
  badges: ['spicy_level_2'],
  needs_review: true,
  review_reasons: ['price'],
  ai_confidence: 0.6,
  choice_ids: [],
  tags: [
    fakeTag('gluten', 'allergen', { source: 'ai', confirmed: false }),
    fakeTag('spicy', 'other', { source: 'ai', confirmed: false }),
  ],
});
/** A dish in two sizes, with nothing said about allergens. */
export const ESPRESSO_DISH = fakeDraftDish({
  id: id(103),
  live_item_id: id(903),
  name: 'Espresso',
  description: null,
  base_price_cents: null,
  badges: [],
  extras: { portion: 'One cup', calories: 5, pairing: 'Tiramisu', notes: ['Contains caffeine'] },
  variants: [
    { id: id(401), name: 'Single', price_cents: 350, is_default: false },
    { id: id(402), name: 'Double', price_cents: 400, is_default: true },
  ],
  choice_ids: [],
  tags: [],
});

export const LUNCH: ServingWindow = {
  id: id(501),
  name: 'Lunch',
  days: [1, 2, 3, 4, 5],
  start_time: '11:30:00',
  end_time: '15:00:00',
};

export const PIZZE_ID = id(201);
export const DRINKS_ID = id(202);
export const DRAFT_ID = id(1);
export const LIVE_ID = id(2);

export const fakeDraftMenu = (fields: Partial<DraftMenu> = {}): DraftMenu => ({
  id: DRAFT_ID,
  restaurant_id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  name: 'Dinner',
  live_menu_id: LIVE_ID,
  import_id: null,
  updated_at: '2026-12-19T20:00:00Z',
  sections: [
    {
      id: PIZZE_ID,
      name: 'Pizze',
      description: 'From the wood oven.',
      availability_id: LUNCH.id,
      items: [fakeDraftDish(), DIAVOLA],
    },
    {
      id: DRINKS_ID,
      name: 'Drinks',
      description: null,
      availability_id: null,
      items: [ESPRESSO_DISH],
    },
  ],
  choices: [CRUST, TOPPINGS],
  ...fields,
});

/** The same menu with nothing left to look at. */
export const fakeReadyMenu = (fields: Partial<DraftMenu> = {}): DraftMenu => {
  const draft = fakeDraftMenu();
  return {
    ...draft,
    sections: draft.sections.map((section) => ({
      ...section,
      items: section.items.filter((dish) => dish.id !== DIAVOLA.id),
    })),
    ...fields,
  };
};

export const fakeManagedMenu = (fields: Partial<ManagedMenu> = {}): ManagedMenu => ({
  name: 'Dinner',
  live_menu_id: LIVE_ID,
  draft_menu_id: null,
  version: 3,
  published_at: '2026-12-11T17:00:00Z',
  items: 26,
  needs_review: 0,
  ...fields,
});
