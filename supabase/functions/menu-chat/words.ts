/**
 * The words people use for allergens and diets. They tell a question about what someone can eat
 * from any other, and keep such claims out of Claude's own words (answer.ts).
 */

import { type Allergen, ALLERGENS, type Diet, DIETS, type Needs } from './menu.ts';

/** Something a dish can be said not to have. Meat, pork and alcohol have no tag of their own. */
type Ingredient = Allergen | 'meat' | 'alcohol' | 'other';

/** Each word, as the source of a regular expression, with what it stands for. */
const INGREDIENT_WORDS: readonly (readonly [string, readonly Ingredient[]])[] = [
  ['gluten', ['gluten']],
  ['wheat|flour|semolina', ['wheat']],
  ['dairy|milk|lactose|cheeses?|butter|cream|yogurt|whey|casein', ['dairy']],
  ['eggs?|mayo(?:nnaise)?', ['egg']],
  ['peanuts?|groundnuts?', ['peanut']],
  [
    'tree ?nuts?|almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|pine ?nuts?',
    ['tree_nut'],
  ],
  ['nuts?', ['peanut', 'tree_nut']],
  ['sesame|tahini', ['sesame']],
  ['soy|soya|tofu|edamame', ['soy']],
  ['anchov(?:y|ies)|fish|salmon|tuna|cod', ['fish']],
  [
    'shellfish|crustaceans?|shrimps?|prawns?|crabs?|lobsters?|oysters?|clams?|mussels?|scallops?|calamari|squid|molluscs?',
    ['shellfish'],
  ],
  ['seafood', ['fish', 'shellfish']],
  ['mustard', ['mustard']],
  ['sul(?:ph|f)ites?', ['sulphites']],
  ['meats?|pork|beef|ham|bacon|lard|chicken|gelatine?|animal products?', ['meat']],
  ['alcohol|wine|beer', ['alcohol']],
  ['allergens?|additives?|msg', ['other']],
];

export const INGREDIENT = `(?:${INGREDIENT_WORDS.map(([words]) => words).join('|')})`;

/** What a word found with `INGREDIENT` stands for. */
function ingredientsOf(word: string): readonly Ingredient[] {
  for (const [words, ingredients] of INGREDIENT_WORDS) {
    if (new RegExp(`^(?:${words})$`).test(word)) return ingredients;
  }
  return ['other'];
}

/** Words that name a diet. "Gluten-free" and the like are also claims about an ingredient. */
const DIET_WORDS: readonly (readonly [string, Diet])[] = [
  ['vegetarians?|veggie', 'vegetarian'],
  ['vegans?|plant[- ]based', 'vegan'],
  ['halal', 'halal'],
  ['kosher', 'kosher'],
  ['gluten[- ]?free|gf|celiacs?|coeliacs?|celiac[- ]friendly', 'gluten_free'],
  ['(?:dairy|lactose|milk)[- ]?free', 'dairy_free'],
];

export const DIET = `(?:${DIET_WORDS.map(([words]) => words).join('|')})`;

function dietOf(word: string): Diet | undefined {
  return DIET_WORDS.find(([words]) => new RegExp(`^(?:${words})$`).test(word))?.[1];
}

/** Lowercase, without accents, with plain quotes, hyphens and single spaces. */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Someone says what they cannot have. It holds for the rest of the conversation. */
const ALLERGY =
  /\b(?:allerg\w*|intoleran\w*|sensitiv\w*|celiacs?|coeliacs?|anaphyla\w*|epi-?pen|react(?:s|ion)? (?:to|badly)|(?:can't|cant|cannot|can not) (?:have|eat|do|tolerate))\b/;

/** Health questions no menu answers: the server does. */
const HEALTH =
  /\b(?:pregnan\w*|breast ?feeding|diabet\w*|keto|fodmap|medic(?:al|ation|ine)\w*|blood (?:sugar|pressure)|cholesterol|low[- ](?:carb|sodium|salt|sugar|fat)|sugar[- ]free|carbs?|sodium|raw (?:egg|fish|meat)|undercooked|toddlers?|bab(?:y|ies)|infants?)\b/;

/** Words that make a question one about allergens, whatever the rest of it says. */
const ALWAYS_ALLERGENS =
  /\b(?:gluten|lactose|dairy|nuts?|peanuts?|tree ?nuts?|sesame|soy|soya|shellfish|crustaceans?|mustard|sul(?:ph|f)ites?)\b/g;
const DIETARY = new RegExp(
  `\\b(?:diet(?:s|ary)?|ingredients?|contain(?:s|ing)?|safe(?:ly)?|religio\\w*|meatless|${DIET}|\\w+-free)\\b`,
);
/** What comes before "cheese" when it is something to avoid, not something to eat. */
const AVOIDED = new RegExp(
  `\\b(?:without|no|not|avoid\\w*|can't|cant|cannot|don't|dont|doesn't|contain(?:s|ing)?|free (?:of|from)|(?:is|are) there|(?:does|do|did) (?!you\\b)(?:[\\w'-]+ ){1,6}(?:have|use|come with))(?: [\\w'-]+){0,3}? (${INGREDIENT})\\b`,
  'g',
);

/** What a question is after. */
export interface Asked extends Needs {
  /** About a diet, an allergen or what is in a dish: answered from the menu's tags alone. */
  dietary: boolean;
  /** Someone said they cannot have something. */
  allergy: boolean;
  /** About someone's health: only their server can help. */
  health: boolean;
}

export function readQuestion(question: string): Asked {
  const text = plain(question);
  const diets = new Set<Diet>();
  const avoid = new Set<Allergen>();
  for (const [word] of text.matchAll(new RegExp(`\\b${DIET}\\b`, 'g'))) {
    const diet = dietOf(word);
    if (diet !== undefined) diets.add(diet);
  }
  // "Any veg options?", but not "grilled veg".
  if (/\b(?:any|pure|all) veg\b|\bveg (?:options?|dish(?:es)?|food|items?|mains?)\b/.test(text)) {
    diets.add('vegetarian');
  }
  // "Gluten-free" is a diet of its own; "nut-free" is only about nuts.
  const rest = text.replace(new RegExp(`\\b${DIET}\\b`, 'g'), ' ');
  const allergy = ALLERGY.test(text);
  const found = [
    ...[...rest.matchAll(ALWAYS_ALLERGENS)].map(([word]) => word),
    ...[...rest.matchAll(new RegExp(`\\b(${INGREDIENT})[- ]free\\b`, 'g'))].map(([, word]) => word!),
    ...[...rest.matchAll(allergy ? new RegExp(`\\b(${INGREDIENT})\\b`, 'g') : AVOIDED)].map(([, word]) =>
      word!
    ),
  ].flatMap(ingredientsOf);
  for (const ingredient of found) {
    if (ingredient === 'meat') diets.add('vegetarian');
    else if (ingredient !== 'alcohol' && ingredient !== 'other') avoid.add(ingredient);
  }
  return {
    dietary: found.length > 0 || diets.size > 0 || allergy || DIETARY.test(text),
    allergy,
    health: HEALTH.test(text),
    diets: [...diets],
    avoid: [...avoid],
  };
}

/** Tags as needs: a diet is wanted, an allergen is avoided. Anything else ("spicy") is neither. */
export function needsOf(codes: readonly string[]): Needs {
  return {
    diets: DIETS.filter((diet) => codes.includes(diet)),
    avoid: ALLERGENS.filter((allergen) => codes.includes(allergen)),
  };
}

export function mergeNeeds(...all: Needs[]): Needs {
  return needsOf(all.flatMap(({ diets, avoid }) => [...diets, ...avoid]));
}
