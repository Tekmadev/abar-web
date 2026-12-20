/**
 * The words people use for allergens and diets. They tell a question about what someone can eat
 * from any other, and keep such claims out of Claude's own words (answer.ts).
 */

import { type Allergen, ALLERGENS, type Diet, DIETS, type Needs } from './menu.ts';

/** Something a dish can be said not to have. Meat, pork and alcohol have no tag of their own. */
type Ingredient = Allergen | 'meat' | 'alcohol' | 'other';

/**
 * Each word, as the source of a regular expression, with what it stands for. In French and Spanish
 * too, without accents; any other language is Claude's to read.
 */
const INGREDIENT_WORDS: readonly (readonly [string, readonly Ingredient[]])[] = [
  ['gluten', ['gluten']],
  ['wheat|flour|semolina|ble|farine|trigo|harina', ['wheat']],
  [
    'dairy|milk|lactose|cheeses?|butter|cream|yogurt|whey|casein|lait|laitiers?|fromages?|beurre|leche|lacteos?|quesos?|mantequilla',
    ['dairy'],
  ],
  ['eggs?|mayo(?:nnaise)?|oeufs?|huevos?', ['egg']],
  ['peanuts?|groundnuts?|arachides?|cacahuetes?|cacahuates?|mani', ['peanut']],
  [
    'tree ?nuts?|almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|pine ?nuts?|noix de cajou|amandes?|noisettes?|pistaches?|almendras?|avellanas?',
    ['tree_nut'],
  ],
  ['nuts?|noix|fruits a coque|nuez|nueces|frutos secos', ['peanut', 'tree_nut']],
  ['sesame|tahini|sesamo|ajonjoli', ['sesame']],
  ['soy|soya|tofu|edamame|soja', ['soy']],
  ['anchov(?:y|ies)|fish|salmon|tuna|cod|poissons?|pescados?', ['fish']],
  [
    'shellfish|crustaceans?|shrimps?|prawns?|crabs?|lobsters?|oysters?|clams?|mussels?|scallops?|calamari|squid|molluscs?|fruits de mer|crevettes?|homards?|crustaces?|mariscos?|camaron(?:es)?|gambas?',
    ['shellfish'],
  ],
  ['seafood', ['fish', 'shellfish']],
  ['mustard|moutarde|mostaza', ['mustard']],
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
  ['vegetarians?|veggie|vegetarian[oa]s?|vegetarien(?:ne)?s?', 'vegetarian'],
  ['vegans?|plant[- ]based|vegan[oa]s?', 'vegan'],
  ['halal', 'halal'],
  ['kosher', 'kosher'],
  // Also the way Spanish, Italian, Portuguese and French say it.
  [
    'gluten[- ]?free|gf|celiacs?|coeliacs?|celiac[- ]friendly|celiac(?:[oa]s?|i|he)|coeliaques?',
    'gluten_free',
  ],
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
    .replace(/\u0153/gi, 'oe')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Someone says what they cannot have. It holds for the rest of the conversation. */
const ALLERGY =
  /\b(?:all?erg\w*|intoleran\w*|sensitiv\w*|celiac(?:[oa]?s?|i|he)|coelia(?:cs?|ques?)|anaphyla\w*|epi-?pen|react(?:s|ion)? (?:to|badly)|(?:can't|cant|cannot|can not) (?:have|eat|do|tolerate))\b/;

/** Health questions no menu answers: the server does. */
const HEALTH =
  /\b(?:pregnan\w*|embaraz\w*|enceinte|incinta|breast ?feeding|diabet\w*|keto|fodmap|medic(?:al|ation|ine)\w*|blood (?:sugar|pressure)|cholesterol|low[- ](?:carb|sodium|salt|sugar|fat)|sugar[- ]free|carbs?|sodium|raw (?:egg|fish|meat)|undercooked|toddlers?|bab(?:y|ies)|infants?)\b/;

/** Words that make a question one about allergens, whatever the rest of it says. */
const ALWAYS_ALLERGENS =
  /\b(?:gluten|lactose|dairy|nuts?|peanuts?|tree ?nuts?|sesame|soy|soya|shellfish|crustaceans?|mustard|sul(?:ph|f)ites?)\b/g;
const DIETARY = new RegExp(
  `\\b(?:diet(?:s|ary)?|ingredients?|contain(?:s|ing)?|safe(?:ly)?|religio\\w*|meatless|${DIET}|\\w+-free)\\b`,
);
/** What comes before "cheese" when it is something to avoid, not something to eat. */
const AVOIDED = new RegExp(
  `\\b(?:without|sans|sin|no|not|avoid\\w*|can't|cant|cannot|don't|dont|doesn't|contain(?:s|ing)?|free (?:of|from)|(?:is|are) there|(?:does|do|did) (?!you\\b)(?:[\\w'-]+ ){1,6}(?:have|use|come with))(?: [\\w'-]+){0,3}? (${INGREDIENT})\\b`,
  'g',
);

/**
 * "Soy celíaco" is Spanish for "I am celiac". The allergen is "soja" or "soya" there, though some
 * write "sin soy".
 */
const SPANISH_I_AM =
  /\bsoy(?= (?:[a-z]+ ){0,2}(?:alergic[oa]|celiac[oa]|vegan[oa]|vegetarian[oa]|diabetic[oa]|intolerante)\b)/g;
const SPANISH =
  /[\u00bf\u00a1]|\b(?:alergic[oa]|celiac[oa]|vegan[oa]s?|vegetarian[oa]s?|intolerante|que|puedo|comer|tienen?|platos?|hay|algo)\b/;
const ENGLISH_TOO =
  /\b(?:the|is|are|does|do|have|has|with|any|anything|can|what|which|for|and|in|it|there|i|i'm)\b/;

function withoutSpanishIAm(text: string): string {
  const rest = text.replace(SPANISH_I_AM, ' ');
  return SPANISH.test(rest) && !ENGLISH_TOO.test(rest)
    ? rest.replace(/(?<!\b(?:con|sin|de|la|tienen?|contienen?|llevan?) )\bsoy\b/g, ' ')
    : rest;
}

/** Which dishes to have or to avoid, and not about certain ones. */
const CHOOSING = new RegExp(
  String
    .raw`\b(?:what (?:can|could|should|would|else|dish(?:es)?|food|do (?:you|i|we))|what(?:'s| is| are) (?:safe|${DIET}|[a-z]+[- ]free)|which(?! of (?:these|those|them|the)\b)|anything|something|options?|stay away|steer clear|avoid|recommend|popular|best|favou?rites?)\b`,
);

/** Asks what is good, however Claude labels the question. */
const RECOMMEND =
  /\b(?:recommend\w*|suggest\w*|popular|best|favou?rites?|(?:should|shall) (?:i|we) (?:get|have|try|order|eat))\b/;

/** "Is the chicken", "Does all of the pasta", "Can I have the soup", "nuts in the cake", "What about the fish". */
const BEFORE_A_DISH = String
  .raw`(?:(?:is|are|was|were|does|do|did|has|can|could|will|would|(?:can|could) i (?:have|eat|get|order))(?: (?:all|any|both|each|some)(?: of)?)?|there (?:[\w'-]+ ){1,4}in|(?:what|how) about)`;
/** A dish by what it is and not by its name, with the words for it. */
const THE_DISH = new RegExp(String.raw`\b${BEFORE_A_DISH} (?:the|your|today's) ((?:[\w'-]+ ?){1,3})`, 'g');
const NOT_A_DISH = String
  .raw`(?! (?:allergy|diet|place|restaurant|kitchen|menu)\b| (?:possible|okay?|fine) (?:to|if)\b)`;
const IT = new RegExp(
  String.raw`\b(?:${BEFORE_A_DISH}|in) (?:it|this|that)\b${NOT_A_DISH}|\b(?:this|that) one\b`,
);
const THEM = new RegExp(String.raw`\b(?:${BEFORE_A_DISH}|in|of) (?:they|them|these|those)\b`);

/** What a question is after. */
export interface Asked extends Needs {
  /** About a diet, an allergen or what is in a dish: answered from the menu's tags alone. */
  dietary: boolean;
  /** Someone said they cannot have something. */
  allergy: boolean;
  /** About someone's health: only their server can help. */
  health: boolean;
  /** The words it used for what to avoid ("almonds"): they do not name a dish. */
  avoidedWords: string[];
  /** About which dishes to have or to avoid, and not about certain ones. */
  choosing: boolean;
  /** It asks what is good here. */
  recommend: boolean;
  /** About dishes it describes ("Is the chicken halal?"), in the words it uses. */
  theDish: string[];
  /** About one dish, or more, from earlier in the conversation ("Does it have gluten?"). */
  refersTo: 'it' | 'them' | null;
}

export function readQuestion(question: string): Asked {
  const text = withoutSpanishIAm(plain(question));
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
  const words = [
    ...[...rest.matchAll(ALWAYS_ALLERGENS)].map(([word]) => word),
    ...[...rest.matchAll(new RegExp(`\\b(${INGREDIENT})[- ]free\\b`, 'g'))].map(([, word]) => word!),
    ...[...rest.matchAll(allergy ? new RegExp(`\\b(${INGREDIENT})\\b`, 'g') : AVOIDED)].map(([, word]) =>
      word!
    ),
  ];
  const found = words.flatMap(ingredientsOf);
  const choosing = CHOOSING.test(text);
  const described = [...rest.replace(/ +/g, ' ').matchAll(THE_DISH)];
  for (const ingredient of found) {
    if (ingredient === 'meat') diets.add('vegetarian');
    else if (ingredient !== 'alcohol' && ingredient !== 'other') avoid.add(ingredient);
  }
  return {
    dietary: found.length > 0 || diets.size > 0 || allergy || DIETARY.test(text),
    allergy,
    health: HEALTH.test(text),
    avoidedWords: [...new Set(words)],
    choosing,
    recommend: RECOMMEND.test(text),
    theDish: choosing ? [] : described.flatMap(([, after]) => after!.trim().split(' ')),
    refersTo: choosing ? null : THEM.test(text) ? 'them' : IT.test(text) ? 'it' : null,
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
