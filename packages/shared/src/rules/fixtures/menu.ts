import type {
  MenuItem,
  MenuModifierGroup,
  MenuSection,
  PublishedMenu,
  RestaurantProfile,
} from '../../schemas';

/**
 * A small Bella Casa menu for tests (the same one the app's tests use), shaped like `get_published_menu` and
 * `get_restaurant_profile` answers. Ids are fixed so tests can name them.
 */

/** A valid version 4 UUID ending in `n` (zero-padded to 12 digits). */
export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export const IDS = {
  restaurant: uuid(1),
  menu: uuid(2),
  starters: uuid(10),
  pizza: uuid(11),
  brunch: uuid(12),
  desserts: uuid(13),
  burrata: uuid(100),
  calamari: uuid(101),
  margherita: uuid(102),
  pasta: uuid(103),
  tiramisu: uuid(104),
  pannaCotta: uuid(105),
  benedict: uuid(106),
  small: uuid(200),
  large: uuid(201),
  toppings: uuid(300),
  basil: uuid(301),
  mushrooms: uuid(302),
  olives: uuid(303),
  prosciutto: uuid(304),
  pastaShape: uuid(310),
  spaghetti: uuid(311),
  penne: uuid(312),
} as const;

export function menuItem(overrides: Partial<MenuItem> & Pick<MenuItem, 'id' | 'name'>): MenuItem {
  return {
    description: null,
    base_price_cents: 1000,
    photo_path: null,
    is_available: true,
    sold_out_until: null,
    badges: [],
    extras: {},
    variants: [],
    modifier_groups: [],
    tags: [],
    allergens_unconfirmed: false,
    ...overrides,
  };
}

export const toppingsGroup: MenuModifierGroup = {
  id: IDS.toppings,
  name: 'Extra toppings',
  min_select: 0,
  max_select: 2,
  free_quantity: 0,
  options: [
    {
      id: IDS.basil,
      name: 'Fresh basil',
      price_delta_cents: 0,
      is_default: false,
      is_available: true,
    },
    {
      id: IDS.mushrooms,
      name: 'Mushrooms',
      price_delta_cents: 200,
      is_default: false,
      is_available: true,
    },
    {
      id: IDS.olives,
      name: 'Olives',
      price_delta_cents: 150,
      is_default: false,
      is_available: false,
    },
    {
      id: IDS.prosciutto,
      name: 'Prosciutto',
      price_delta_cents: 400,
      is_default: false,
      is_available: true,
    },
  ],
};

export const pastaShapeGroup: MenuModifierGroup = {
  id: IDS.pastaShape,
  name: 'Pasta',
  min_select: 1,
  max_select: 1,
  free_quantity: 0,
  options: [
    {
      id: IDS.spaghetti,
      name: 'Spaghetti',
      price_delta_cents: 0,
      is_default: true,
      is_available: true,
    },
    { id: IDS.penne, name: 'Penne', price_delta_cents: 0, is_default: false, is_available: true },
  ],
};

export const burrata = menuItem({
  id: IDS.burrata,
  name: 'Burrata & heirloom tomato',
  description: 'Creamy burrata, sweet tomatoes, basil oil. Serves 2.',
  base_price_cents: 1600,
  photo_path: 'bella-casa/burrata.webp',
  badges: ['popular'],
  tags: [
    { code: 'vegetarian', kind: 'diet', status: 'contains' },
    { code: 'gluten', kind: 'allergen', status: 'free_of' },
    { code: 'dairy', kind: 'allergen', status: 'contains' },
  ],
});

export const calamari = menuItem({
  id: IDS.calamari,
  name: 'Crispy calamari',
  description: 'Lemon, garlic aioli. Fried in shared oil.',
  base_price_cents: 1500,
  allergens_unconfirmed: true,
  tags: [
    { code: 'shellfish', kind: 'allergen', status: 'contains' },
    { code: 'gluten', kind: 'allergen', status: 'free_of' },
    { code: 'dairy_free', kind: 'diet', status: 'contains' },
  ],
});

export const margherita = menuItem({
  id: IDS.margherita,
  name: 'Margherita, wood-fired',
  description: 'San Marzano tomato, fior di latte, basil.',
  base_price_cents: null,
  variants: [
    { id: IDS.small, name: 'Small', price_cents: 1600, is_default: true },
    { id: IDS.large, name: 'Large', price_cents: 2000, is_default: false },
  ],
  modifier_groups: [toppingsGroup],
  tags: [{ code: 'vegetarian', kind: 'diet', status: 'contains' }],
});

export const pasta = menuItem({
  id: IDS.pasta,
  name: 'Cacio e pepe',
  base_price_cents: 1900,
  modifier_groups: [pastaShapeGroup],
});

export const tiramisu = menuItem({
  id: IDS.tiramisu,
  name: 'Tiramisu',
  base_price_cents: 1100,
  sold_out_until: '2030-01-01T05:00:00Z',
});

export const pannaCotta = menuItem({
  id: IDS.pannaCotta,
  name: 'Panna cotta',
  base_price_cents: 1000,
  is_available: false,
});

export const benedict = menuItem({
  id: IDS.benedict,
  name: 'Eggs benedict',
  base_price_cents: 1700,
});

export const sections: MenuSection[] = [
  {
    id: IDS.starters,
    name: 'Starters',
    description: null,
    availability: null,
    items: [burrata, calamari],
  },
  {
    id: IDS.pizza,
    name: 'Pizza & pasta',
    description: null,
    availability: null,
    items: [margherita, pasta],
  },
  {
    id: IDS.brunch,
    name: 'Brunch',
    description: 'Weekends only.',
    // Saturday and Sunday, 10:00 to 14:00 in Toronto.
    availability: { name: 'Weekend brunch', days: [0, 6], start_time: '10:00', end_time: '14:00' },
    items: [benedict],
  },
  {
    id: IDS.desserts,
    name: 'Desserts',
    description: null,
    availability: null,
    items: [tiramisu, pannaCotta],
  },
];

export const bellaCasaMenu: PublishedMenu = {
  restaurant_id: IDS.restaurant,
  currency: 'CAD',
  timezone: 'America/Toronto',
  menus: [
    {
      id: IDS.menu,
      name: 'Dinner',
      version: 3,
      published_at: '2026-12-10T15:00:00Z',
      sections,
    },
  ],
};

export const bellaCasaProfile: RestaurantProfile = {
  id: IDS.restaurant,
  slug: 'bella-casa',
  name: 'Bella Casa',
  status: 'live',
  cuisine: 'Italian',
  logo_path: null,
  theme: {
    colors: {
      primary: '#A3162B',
      onPrimary: '#FFFFFF',
      primarySoft: '#FBE9EC',
      headerBg: '#A3162B',
      onHeader: '#FFFFFF',
    },
    source: 'owner_pick',
  },
  page_theme: null,
  // Every day 11:00 to 22:00, and Friday until 1 AM.
  hours: [0, 1, 2, 3, 4, 6]
    .map((day) => ({ day, open: '11:00', close: '22:00' }))
    .concat([{ day: 5, open: '11:00', close: '01:00' }]),
  timezone: 'America/Toronto',
  city: 'Toronto',
  region: 'ON',
  ordering_mode: 'abar_screen',
  external_order_url: null,
  google_review_url: null,
  currency: 'CAD',
  welcome_offer: null,
  menu_chat: true,
  whole_menu_halal: false,
  halal_certified_by: null,
};
