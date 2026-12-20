import type { AllergenCode, DietCode } from '@tekmadev/abar-shared';

/**
 * The sample menus of the import's check (docs/AI.md, "Checking the menu import"). Every restaurant
 * here is made up. `make-samples.ts` draws these as a restaurant would print them, and `grade.ts`
 * compares what was read with them, so both always come from the same words and prices.
 */

export interface SampleChoice {
  name: string;
  atLeast: number;
  /** Null when a guest may take as many as they like. */
  atMost: number | null;
  /** Each option with what it adds, in cents. */
  options: readonly (readonly [string, number])[];
}

export interface SampleDish {
  name: string;
  description?: string;
  /** In cents. Null when the menu prints "MP": the owner has to set it. */
  price?: number | null;
  sizes?: readonly (readonly [string, number])[];
  /** Only what the menu prints for the dish. */
  diets?: readonly DietCode[];
  contains?: readonly AllergenCode[];
  chilies?: 1 | 2 | 3;
  choices?: readonly SampleChoice[];
}

export interface SampleSection {
  name: string;
  description?: string;
  choicesForAll?: readonly SampleChoice[];
  dishes: readonly SampleDish[];
}

export interface SampleMenu {
  id: 'trattoria' | 'diner' | 'bistro' | 'thai' | 'sushi';
  restaurant: string;
  /** In `samples/`, in the order an owner would choose them. */
  files: readonly string[];
  menus: readonly { name: string; sections: readonly SampleSection[] }[];
}

const d = (
  name: string,
  price: number | null,
  description = '',
  more: Omit<SampleDish, 'name' | 'price' | 'description'> = {},
): SampleDish => ({ name, price, ...(description === '' ? {} : { description }), ...more });

const sized = (
  name: string,
  sizes: readonly (readonly [string, number])[],
  description = '',
  more: Omit<SampleDish, 'name' | 'sizes' | 'description'> = {},
): SampleDish => ({ name, sizes, ...(description === '' ? {} : { description }), ...more });

const V = { diets: ['vegetarian'] } as const;
const VG = { diets: ['vegan'] } as const;
const GF = { diets: ['gluten_free'] } as const;
const V_GF = { diets: ['vegetarian', 'gluten_free'] } as const;

const wine = (name: string, glass: number, bottle: number, from: string) =>
  sized(
    name,
    [
      ['Glass', glass],
      ['Bottle', bottle],
    ],
    from,
  );

/** One page in two columns, symbols with a key, wine by the glass and the bottle. */
const trattoria: SampleMenu = {
  id: 'trattoria',
  restaurant: 'Trattoria Finta',
  files: ['trattoria.pdf'],
  menus: [
    {
      name: 'Dinner',
      sections: [
        {
          name: 'Antipasti',
          dishes: [
            d('Olive miste', 700, 'Warm olives, orange, fennel seed', VG),
            d(
              'Bruschetta al pomodoro',
              1100,
              'Grilled bread, marinated tomatoes, garlic, basil',
              VG,
            ),
            d('Burrata', 1900, 'Roasted peppers, pine nuts, basil oil', V_GF),
            d('Carpaccio di manzo', 1800, 'Raw beef, rocket, capers, shaved parmesan', GF),
            d('Calamari fritti', 1700, 'Crisp squid, lemon, spicy mayonnaise'),
          ],
        },
        {
          name: 'Pasta',
          description: 'Made here every morning. Gluten-free penne on request.',
          dishes: [
            d('Cacio e pepe', 2000, 'Tonnarelli, pecorino, black pepper', V),
            d('Carbonara', 2200, 'Rigatoni, guanciale, egg yolk, pecorino'),
            d('Tagliatelle al ragù', 2300, 'Beef and pork cooked for six hours'),
            d('Ravioli di zucca', 2250, 'Squash, brown butter, sage, amaretti', V),
            d('Linguine alle vongole', 2600, 'Clams, white wine, parsley, chili'),
            d('Gnocchi al pesto', 2100, 'Potato gnocchi, basil pesto, green beans', V),
          ],
        },
        {
          name: 'Secondi',
          dishes: [
            d('Pollo alla diavola', 2700, 'Half chicken, Calabrian chili, charred lemon', GF),
            d('Branzino', 3400, 'Whole sea bass, salsa verde, fennel salad', GF),
            d('Melanzane alla parmigiana', 2300, 'Eggplant, tomato, mozzarella, basil', V),
            d('Bistecca', 4200, 'Twelve-ounce striploin, rosemary potatoes', GF),
          ],
        },
        {
          name: 'Dolci',
          dishes: [
            d('Tiramisù', 1100, 'Espresso, mascarpone, cocoa', V),
            d('Panna cotta', 1000, 'Vanilla, seasonal fruit', GF),
            d('Affogato', 850, 'Fior di latte gelato, hot espresso', V_GF),
          ],
        },
        {
          name: 'Vino rosso',
          dishes: [
            wine('Montepulciano', 1100, 4400, 'Abruzzo'),
            wine('Chianti Classico', 1400, 5800, 'Tuscany'),
            wine('Nero d’Avola', 1200, 4900, 'Sicily'),
          ],
        },
        {
          name: 'Vino bianco',
          dishes: [
            wine('Pinot grigio', 1100, 4500, 'Veneto'),
            wine('Vermentino', 1300, 5300, 'Sardinia'),
            wine('Soave', 1200, 4800, 'Veneto'),
          ],
        },
      ],
    },
  ],
};

const SIDE: SampleChoice = {
  name: 'Side',
  atLeast: 1,
  atMost: 1,
  options: [
    ['Fries', 0],
    ['Green salad', 0],
    ['Onion rings', 300],
  ],
};
const ADD: SampleChoice = {
  name: 'Add',
  atLeast: 0,
  atMost: null,
  options: [
    ['Bacon', 300],
    ['Fried egg', 200],
    ['Extra patty', 500],
  ],
};

/** Three pages, a section that goes on over the page, choices for a whole section. */
const diner: SampleMenu = {
  id: 'diner',
  restaurant: 'Maple & Third Diner',
  files: ['diner.pdf'],
  menus: [
    {
      name: 'Menu',
      sections: [
        {
          name: 'Breakfast all day',
          dishes: [
            d('Two eggs any style', 1195, 'Home fries, toast'),
            d('The Third', 1695, 'Three eggs, bacon, sausage, beans, toast'),
            d('Buttermilk pancakes', 1350, 'Stack of three, maple syrup, butter'),
            d('Blueberry pancakes', 1525, 'Stack of three, maple syrup, butter'),
            d('French toast', 1395, 'Thick-cut brioche, cinnamon, berries'),
            d('Eggs Benedict', 1750, 'Peameal bacon, hollandaise, English muffin'),
            d('Smoked salmon Benedict', 1950, 'Smoked salmon, hollandaise, English muffin'),
            d('Western omelette', 1650, 'Ham, peppers, onion, cheddar'),
            d('Garden omelette', 1595, 'Mushrooms, spinach, tomato, goat cheese'),
            d('Breakfast burrito', 1575, 'Scrambled eggs, beans, cheese, salsa'),
            d('Oatmeal', 850, 'Brown sugar, raisins'),
            d('Side of bacon', 495),
            d('Side of sausages', 495),
          ],
        },
        {
          name: 'Soups and salads',
          dishes: [
            sized(
              'Soup of the day',
              [
                ['Cup', 595],
                ['Bowl', 895],
              ],
              'With a roll',
            ),
            sized(
              'Chili',
              [
                ['Cup', 795],
                ['Bowl', 1195],
              ],
              'Beef, beans, cheddar, sour cream',
            ),
            sized(
              'Caesar salad',
              [
                ['Small', 995],
                ['Large', 1495],
              ],
              'Romaine, croutons, bacon',
            ),
            sized(
              'House salad',
              [
                ['Small', 795],
                ['Large', 1195],
              ],
              'Greens, tomato, cucumber',
            ),
            d('Cobb salad', 1895, 'Chicken, bacon, egg, avocado, blue cheese'),
          ],
        },
        {
          name: 'Burgers',
          description: 'Six ounces of fresh beef on a toasted potato bun.',
          choicesForAll: [SIDE, ADD],
          dishes: [
            d('Classic', 1595, 'Lettuce, tomato, pickle, onion'),
            d('Cheeseburger', 1695, 'American cheese, pickle, burger sauce'),
            d('Bacon cheddar', 1850, 'Smoked bacon, old cheddar, onion jam'),
            d('Mushroom Swiss', 1825, 'Fried mushrooms, Swiss cheese, garlic mayo'),
            d('The Blue', 1875, 'Blue cheese, crispy onions, pepper sauce'),
            d('Crispy chicken', 1750, 'Fried chicken thigh, slaw, hot honey'),
            d('Beyond burger', 1795, 'Plant-based patty, lettuce, tomato, pickle'),
          ],
        },
        {
          name: 'Sandwiches',
          choicesForAll: [SIDE],
          dishes: [
            d('Club', 1725, 'Turkey, bacon, lettuce, tomato, mayo'),
            d('Reuben', 1795, 'Corned beef, sauerkraut, Swiss, rye'),
            d('Grilled cheese', 1295, 'Cheddar and mozzarella on sourdough'),
            d('BLT', 1395, 'Bacon, lettuce, tomato, mayo'),
            d('Tuna melt', 1595, 'Tuna salad, cheddar, rye'),
            d('Hot turkey', 1695, 'Open-faced, gravy, cranberry'),
          ],
        },
        {
          name: 'Plates',
          dishes: [
            d('Meatloaf', 1995, 'Mashed potatoes, gravy, green beans'),
            d('Fish and chips', 2095, 'Beer-battered haddock, slaw, tartar sauce'),
            d('Liver and onions', 1795, 'Mashed potatoes, gravy'),
            d('Roast chicken', 2195, 'Quarter chicken, stuffing, seasonal vegetables'),
            d('Steak frites', 2895, 'Ten-ounce sirloin, peppercorn sauce'),
            d('Macaroni and cheese', 1595, 'Three cheeses, breadcrumbs'),
            d('Chicken pot pie', 1895, 'Peas, carrots, flaky pastry'),
          ],
        },
        {
          name: 'Desserts',
          dishes: [
            d('Apple pie', 795, 'Warm, with cheddar or ice cream'),
            d('Butter tart', 450),
            d('Coconut cream pie', 825),
            d('Banana split', 995, 'Three scoops, chocolate, whipped cream, cherry'),
            sized(
              'Milkshake',
              [
                ['Regular', 750],
                ['Large', 925],
              ],
              'Vanilla, chocolate or strawberry',
            ),
          ],
        },
        {
          name: 'Drinks',
          dishes: [
            d('Coffee', 325, 'Free refills'),
            d('Tea', 325),
            d('Hot chocolate', 450),
            sized('Orange juice', [
              ['Small', 350],
              ['Large', 525],
            ]),
            d('Soft drinks', 350, 'Cola, diet cola, ginger ale, lemon-lime'),
            d('Root beer float', 650),
          ],
        },
      ],
    },
  ],
};

/** A photo of a menu in French, with a decimal comma. */
const bistro: SampleMenu = {
  id: 'bistro',
  restaurant: 'Bistro Chez Personne',
  files: ['bistro.jpg'],
  menus: [
    {
      name: 'Menu',
      sections: [
        {
          name: 'Entrées',
          dishes: [
            d('Soupe à l’oignon', 1250, 'Croûtons, fromage gratiné'),
            d('Tartare de saumon', 1800, 'Aneth, câpres, citron'),
            d('Salade de chèvre chaud', 1550, 'Noix, miel, vinaigrette'),
            d('Terrine de campagne', 1400, 'Cornichons, moutarde, pain grillé'),
            d('Escargots à l’ail', 1650, 'Beurre persillé'),
          ],
        },
        {
          name: 'Plats',
          dishes: [
            d('Steak frites', 3250, 'Bavette, sauce au poivre'),
            d('Confit de canard', 2975, 'Pommes sarladaises, salade verte'),
            d('Moules marinières', 2400, 'Vin blanc, échalotes, frites'),
            d('Joue de bœuf braisée', 3100, 'Purée, carottes, jus au vin rouge'),
            d('Pâtes aux champignons', 2350, 'Crème, thym, parmesan'),
            d('Poisson du jour', null, 'Demandez à votre serveur'),
          ],
        },
        {
          name: 'Desserts',
          dishes: [
            d('Crème brûlée', 1050),
            d('Tarte au sucre', 950, 'Crème fraîche'),
            d('Mousse au chocolat', 1025),
            d('Assiette de fromages', 1850, 'Trois fromages d’ici, confiture'),
          ],
        },
      ],
    },
  ],
};

const PROTEIN: SampleChoice = {
  name: 'Choice of',
  atLeast: 1,
  atMost: 1,
  options: [
    ['Tofu', 0],
    ['Chicken', 0],
    ['Beef', 200],
    ['Shrimp', 400],
  ],
};

/** Two photos that overlap, numbers before the dishes, chilies, and allergens by letter. */
const thai: SampleMenu = {
  id: 'thai',
  restaurant: 'Baan Somsaan',
  files: ['thai-1.jpg', 'thai-2.jpg'],
  menus: [
    {
      name: 'Menu',
      sections: [
        {
          name: 'Starters',
          dishes: [
            d('Fresh rolls', 895, 'Rice paper, herbs, peanut sauce', { contains: ['peanut'] }),
            d('Spring rolls', 795, 'Four pieces, plum sauce', { contains: ['wheat'] }),
            d('Chicken satay', 1095, 'Four skewers, cucumber relish', { contains: ['peanut'] }),
            d('Fish cakes', 1150, 'Red curry, green beans', {
              contains: ['fish', 'egg'],
              chilies: 1,
            }),
            d('Papaya salad', 1295, 'Lime, dried shrimp, tomato', {
              contains: ['peanut', 'fish', 'shellfish'],
              chilies: 2,
            }),
          ],
        },
        {
          name: 'Soups',
          dishes: [
            sized(
              'Tom yum',
              [
                ['Small', 795],
                ['Large', 1495],
              ],
              'Lemongrass, lime leaf, mushrooms',
              {
                contains: ['shellfish'],
                chilies: 2,
              },
            ),
            sized(
              'Tom kha',
              [
                ['Small', 795],
                ['Large', 1495],
              ],
              'Coconut, galangal, mushrooms',
              {
                contains: ['fish'],
                chilies: 1,
              },
            ),
          ],
        },
        {
          name: 'Noodles',
          description: 'All noodles with tofu or chicken. Beef +2, shrimp +4.',
          choicesForAll: [PROTEIN],
          dishes: [
            d('Pad Thai', 1695, 'Rice noodles, tamarind, egg, bean sprouts', {
              contains: ['peanut', 'egg', 'fish'],
            }),
            d('Pad see ew', 1695, 'Wide noodles, dark soy, Chinese broccoli', {
              contains: ['egg', 'soy', 'wheat'],
            }),
            d('Drunken noodles', 1750, 'Wide noodles, basil, peppers', {
              contains: ['soy', 'wheat'],
              chilies: 3,
            }),
            d('Khao soi', 1850, 'Egg noodles, curry broth, pickled mustard greens', {
              contains: ['egg', 'wheat'],
              chilies: 2,
            }),
          ],
        },
        {
          name: 'Curries',
          description: 'With jasmine rice.',
          dishes: [
            d('Green curry', 1795, 'Bamboo, basil, eggplant', {
              contains: ['fish', 'shellfish'],
              chilies: 3,
            }),
            d('Red curry', 1795, 'Squash, basil, peppers', {
              contains: ['fish', 'shellfish'],
              chilies: 2,
            }),
            d('Massaman curry', 1895, 'Beef, potato, onion', { contains: ['peanut', 'fish'] }),
            d('Panang curry', 1795, 'Lime leaf, peppers', {
              contains: ['peanut', 'fish', 'shellfish'],
              chilies: 1,
            }),
          ],
        },
        {
          name: 'Rice and sides',
          dishes: [
            d('Pineapple fried rice', 1650, 'Cashews, raisins, egg', {
              contains: ['tree_nut', 'egg'],
            }),
            d('Basil fried rice', 1595, 'Peppers, onion, egg', {
              contains: ['egg', 'soy'],
              chilies: 2,
            }),
            d('Jasmine rice', 300),
            d('Sticky rice', 400),
            d('Morning glory', 1195, 'Garlic, chili, soybean paste', {
              contains: ['soy'],
              chilies: 1,
            }),
          ],
        },
        {
          name: 'Sweets',
          dishes: [
            d('Mango sticky rice', 995, 'Coconut cream, sesame', { contains: ['sesame'] }),
            d('Fried banana', 850, 'Honey, coconut ice cream', { contains: ['wheat'] }),
          ],
        },
      ],
    },
  ],
};

const roll = (name: string, six: number, twelve: number, description: string, more = {}) =>
  sized(
    name,
    [
      ['6 pc', six],
      ['12 pc', twelve],
    ],
    description,
    more,
  );

/** An Excel file with a sheet for lunch and one for dinner, and a column for each size. */
const sushi: SampleMenu = {
  id: 'sushi',
  restaurant: 'Sushi Nobody',
  files: ['sushi.xlsx'],
  menus: [
    {
      name: 'Lunch',
      sections: [
        {
          name: 'Bento',
          dishes: [
            d('Salmon teriyaki bento', 1850, 'Rice, salad, miso soup'),
            d('Chicken katsu bento', 1750, 'Rice, salad, miso soup'),
            d('Tofu bento', 1600, 'Rice, salad, miso soup', V),
          ],
        },
        {
          name: 'Bowls',
          dishes: [
            d('Chirashi', 2200, 'Assorted raw fish on rice'),
            d('Poke bowl', 1750, 'Tuna, edamame, seaweed'),
            d('Udon', 1450, 'Tempura shrimp, dashi'),
          ],
        },
      ],
    },
    {
      name: 'Dinner',
      sections: [
        {
          name: 'Rolls',
          dishes: [
            roll('Salmon avocado', 900, 1600, 'Fresh salmon, avocado'),
            roll('Spicy tuna', 950, 1700, 'Tuna, spicy mayo, crunch'),
            roll('Dynamite', 1100, 1950, 'Shrimp tempura, masago'),
            roll('Cucumber', 500, 900, 'Cucumber, sesame', VG),
            roll('Dragon', 1400, 2500, 'Eel, avocado, sweet soy'),
          ],
        },
        {
          name: 'Nigiri',
          description: 'Two pieces',
          dishes: [
            d('Salmon', 700),
            d('Tuna', 800),
            d('Yellowtail', 850),
            d('Sweet egg', 500, '', V),
          ],
        },
        {
          name: 'Hot dishes',
          dishes: [
            d('Gyoza', 850, 'Pork and cabbage, five pieces'),
            d('Agedashi tofu', 800, 'Crisp tofu in broth'),
            d('Black cod miso', 2800, 'Marinated for two days'),
            d('Vegetable tempura', 1300, 'Six pieces', V),
          ],
        },
      ],
    },
  ],
};

export const SAMPLES: readonly SampleMenu[] = [trattoria, diner, bistro, thai, sushi];
