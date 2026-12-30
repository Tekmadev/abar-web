/**
 * What a guest is shown. Claude reads the question and picks dishes; this decides the rest, in code
 * (build plan 9.3; CLAUDE.md: allergen data only when the owner confirmed it, otherwise "Ask
 * staff").
 *
 * Claude never writes a word about a diet or an allergen that a guest sees. A dietary question is
 * answered from the menu's confirmed tags: each dish fits, conflicts, or is one to ask about, and
 * the web and the app say so in their own fixed words. Checking Claude's sentences instead was tried
 * first and let too much through ("Everything else is fine", or just "No"). Nor does Claude decide
 * alone which dishes such an answer is about: a list of what to avoid comes from the whole menu, and
 * "it" is the dish shown last.
 *
 * Any other answer may be in Claude's words, unless they stray into diets, allergens, prices that
 * are not on the menu, or links. Then the guest sees the dishes without them.
 */

import {
  type Dish,
  hasDietaryFacts,
  type MenuView,
  type PublishedItem,
  type TagCode,
  type Verdict,
  verdictOnMenu,
} from './menu.ts';
import { type Asked, DIET, INGREDIENT, mergeNeeds, needsOf, plain, readQuestion } from './words.ts';

export type Topic = 'general' | 'dietary' | 'recommendation' | 'off_topic';
export const TOPICS: readonly Topic[] = ['general', 'dietary', 'recommendation', 'off_topic'];

export type About = 'dishes' | 'choice';
export const ABOUT: readonly About[] = ['dishes', 'choice'];

export type Outcome = 'answered' | 'ask_server' | 'off_topic' | 'refused';
/** Why Claude's words were left out (chat_messages.stopped_by). */
export type StoppedBy = 'diet_words' | 'price' | 'promise' | 'link' | 'language' | 'length';

/** How Claude read the question. */
export interface Reading {
  topic: Topic;
  /** Whether it is about certain dishes, or about which ones to choose. */
  about: About | null;
  /** Diets wanted and allergens to avoid, as tag codes. */
  needs: readonly string[];
  /** Dishes it picked, already only ones on the menu. */
  dishes: readonly Dish[];
}

export interface Asking {
  question: string;
  /** What the same person asked before in this conversation. */
  earlier: readonly string[];
  /** The diets and allergens saved on their account. */
  prefs: readonly string[];
  /** Dishes nobody can order right now. */
  unavailable: ReadonlySet<Dish>;
  /** The dishes of the last answer that had any. */
  lastShown: readonly Dish[];
}

export interface ShownDish {
  dish: Dish;
  /** How it stands with the needs; null when there are none. */
  verdict: Verdict | null;
}

export interface Plan {
  outcome: Outcome;
  topic: Topic;
  needs: TagCode[];
  dishes: ShownDish[];
  /** How many more dishes fit. */
  more: number;
  /** Whether Claude's own words may go with it, once `stopWords` has passed them. */
  speaks: boolean;
  /** Show "Menu details can change. Please confirm allergens with your server." with it. */
  confirm: boolean;
  /**
   * They asked about halal, and the restaurant says its whole menu is, with who certified it if it
   * told. The web and the app say it as the restaurant's word, never as Claude's or Abar's.
   */
  wholeMenuHalal: boolean;
  halalCertifiedBy: string | null;
}

const MAX_DISHES = 8;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text without the menu's dish names, so "Peanut noodle bowl" is not a claim about peanuts. */
function withoutDishNames(text: string, view: MenuView): { rest: string; named: Dish[] } {
  const byName = new Map<string, Dish[]>();
  for (const dish of view.dishes) {
    const name = plain(dish.item.name).trim();
    byName.set(name, [...(byName.get(name) ?? []), dish]);
  }
  const named: Dish[] = [];
  let rest = plain(text);
  for (const [name, dishes] of [...byName].sort(([a], [b]) => b.length - a.length)) {
    rest = rest.replace(new RegExp(`(?<![a-z0-9])${escaped(name)}(?:'?s)?(?![a-z0-9])`, 'g'), () => {
      named.push(...dishes);
      return ' # ';
    });
  }
  return { rest, named };
}

const COMMON_WORDS = /^(?:with|from|free|menu|dish|side|main|that|have|what|does|there|this|your|today)$/;

const A_DIET = new RegExp(`^(?:${DIET})$`);

/** The longer words of a text, without the s of a plural. */
function wordsOf(text: string): string[] {
  return (plain(text).match(/[a-z]{4,}/g) ?? []).map((word) => word.replace(/s$/, '')).filter((word) =>
    !COMMON_WORDS.test(word) && !A_DIET.test(word)
  );
}

const uses = (text: string | null, words: readonly string[]) =>
  wordsOf(text ?? '').some((word) => words.includes(word));

/** The dishes with any of the words in their name, or else those with one in their description. */
function mentioning(words: readonly string[], dishes: readonly Dish[]): Dish[] {
  const byName = dishes.filter(({ item }) => uses(item.name, words));
  return byName.length > 0 ? byName : dishes.filter(({ item }) => uses(item.description, words));
}

/** The dishes a dietary question is about. None when it asks which dishes to have or to avoid. */
function dishesAskedAbout(
  asked: Asked,
  { question, lastShown }: Asking,
  reading: Reading,
  view: MenuView,
): Dish[] {
  const { rest, named } = withoutDishNames(question, view);
  const avoided = asked.avoidedWords.flatMap(wordsOf);
  const words = wordsOf(rest).filter((word) => !avoided.includes(word));
  // "The Alfredo" or "the pasta", for dishes Claude picked. "Almonds" in an allergy does not name the
  // croissant.
  const inPart = reading.dishes.filter(({ item, section }) => uses(item.name, words) || uses(section, words));
  if (named.length > 0) return [...new Set([...named, ...inPart])];
  if (asked.choosing) return [];
  if (inPart.length > 0) return inPart;
  const described = asked.theDish.flatMap(wordsOf).filter((word) => !avoided.includes(word));
  const mentioned = mentioning(described, view.dishes);
  // "Does the chicken have dairy in it?" is about the chicken, whatever was shown before.
  if (asked.refersTo !== null && mentioned.length === 0 && lastShown.length > 0) {
    const meant = asked.refersTo === 'it' ? reading.dishes.filter((dish) => lastShown.includes(dish)) : [];
    return meant.length > 0 ? meant : [...new Set([...lastShown, ...reading.dishes])];
  }
  if (reading.dishes.length > 0 && (reading.about === 'dishes' || described.length > 0 || asked.refersTo)) {
    const both = reading.dishes.filter((dish) => mentioned.includes(dish));
    return both.length > 0 ? both : [...reading.dishes];
  }
  return mentioned.length <= MAX_DISHES ? mentioned : [];
}

export function planAnswer(reading: Reading, asking: Asking, view: MenuView): Plan {
  const { rest, named } = withoutDishNames(asking.question, view);
  const asked = readQuestion(rest);
  const allergies = asking.earlier.map((question) => readQuestion(withoutDishNames(question, view).rest))
    .filter(({ allergy }) => allergy);
  const needs = mergeNeeds(asked, needsOf(reading.needs), needsOf(asking.prefs), ...allergies);
  const codes: TagCode[] = [...needs.diets, ...needs.avoid];
  const dietary = asked.dietary || reading.topic === 'dietary' || reading.needs.length > 0;
  const topic: Topic = dietary || asked.health ? 'dietary' : reading.topic;
  const wholeMenuHalal = view.menu.whole_menu_halal === true &&
    [...asked.diets, ...needsOf(reading.needs).diets].includes('halal');

  const plan = (outcome: Outcome, dishes: ShownDish[], { more = 0, speaks = false } = {}): Plan => ({
    outcome,
    topic,
    needs: codes,
    dishes,
    more,
    speaks,
    confirm: topic === 'dietary' || (topic !== 'off_topic' && codes.length > 0) ||
      dishes.some(({ dish }) => hasDietaryFacts(dish)),
    wholeMenuHalal,
    halalCertifiedBy: wholeMenuHalal ? view.menu.halal_certified_by ?? null : null,
  });
  const judged = (dish: Dish): ShownDish => ({
    dish,
    verdict: codes.length === 0 ? null : verdictOnMenu(view, dish, needs),
  });

  if (asked.health) return plan('ask_server', []);
  if (topic === 'off_topic') return plan('off_topic', []);

  const all = view.dishes.map(judged);
  const fitting = all.filter(({ dish, verdict }) => verdict === 'fits' && !asking.unavailable.has(dish));
  const fits = (dishes: ShownDish[]) => {
    const shown = dishes.slice(0, MAX_DISHES);
    return plan('answered', shown, { more: fitting.length - shown.length });
  };

  if (!dietary) {
    // A dish someone asks about is shown even when Claude left it out, say because it is sold out.
    const picked = topic === 'general' ? [...new Set([...named, ...reading.dishes])] : reading.dishes;
    // So are "the pizzas", with their verdict. A dish they cannot have is never one to choose from.
    const askedAbout = (dish: Dish) =>
      named.includes(dish) || uses(dish.item.name, wordsOf(rest)) ||
      (topic === 'general' && reading.about === 'dishes' && !asked.choosing);
    const dishes = picked.map(judged).filter(({ dish, verdict }) =>
      verdict !== 'conflicts' || askedAbout(dish)
    ).slice(0, MAX_DISHES);
    const noneLeft = picked.length > 0 && dishes.length === 0;
    // Praise from Claude reads as "you can have this", so dishes to choose from speak for themselves.
    const choosing = topic === 'recommendation' || (asked.recommend && reading.dishes.length > 0);
    const strict = codes.length > 0 && (choosing || allergies.length > 0 || noneLeft);
    // "What is popular?", when they cannot have any of it: what they can have.
    if (strict && dishes.length === 0 && fitting.length > 0) return fits(fitting);
    return plan('answered', dishes, { speaks: !strict });
  }

  // "Does the Alfredo have dairy?", "Is the chicken halal?", "What is in it?"
  const about = dishesAskedAbout(asked, asking, reading, view);
  if (about.length > 0) return plan('answered', about.slice(0, MAX_DISHES).map(judged));
  if (codes.length === 0) {
    return reading.dishes.length > 0
      ? plan('answered', reading.dishes.slice(0, MAX_DISHES).map(judged))
      : plan('ask_server', []);
  }
  // "What can I have?": the ones Claude picked if any fit, otherwise the whole menu.
  if (fitting.length > 0) {
    const picked = fitting.filter(({ dish }) => reading.dishes.includes(dish));
    return fits(picked.length > 0 ? picked : fitting);
  }
  // Nothing is confirmed: say which dishes to stay away from, also those served at another time. The
  // rest are to ask about. A list too long to show whole is left to the server.
  const conflicts = all.filter(({ verdict }) => verdict === 'conflicts');
  const now = conflicts.filter(({ dish }) => !asking.unavailable.has(dish));
  const avoid = conflicts.length <= MAX_DISHES ? conflicts : now;
  return avoid.length > 0 && avoid.length <= MAX_DISHES ? plan('answered', avoid) : plan('ask_server', []);
}

// ---------------------------------------------------------------------------------------------
// Claude's own words
// ---------------------------------------------------------------------------------------------

const DIET_WORDS = new RegExp(
  [
    String
      .raw`\b(?:${DIET}|allerg\w*|hypoallergenic|intoleran\w*|sensitiv\w*|(?:un)?safe(?:ly|r|st|ty)?|diet(?:s|ary)?|religio\w*|healthy|healthier|healthiest)\b`,
    String.raw`\w[- ]free\b|\bfree (?:of|from)\b|\bcontain\w*\b|\bcross[- ]?contam\w*|\bguarante\w+`,
    String.raw`\b(?:egg|dairy|nut|gluten|wheat|soy|fish|meat)less\b`,
    String.raw`\b(?:pregnan\w*|diabet\w*|keto|fodmap|low[- ](?:carb|sodium|salt|sugar|fat))\b`,
    String.raw`\b(?:suitable|ok|okay|fine) (?:for|to)\b`,
    String.raw`\b(?:you|they|he|she) (?:can|could|may) (?:\w+ )?(?:eat|have)\b`,
    String.raw`\b(?:leave|leaving|left|hold|holding|skip|omit|remove|swap|substitut\w*|replac\w*)\b`,
  ].join('|'),
);
const WITHOUT = /\b(?:no|not|none|nothing|never|without|zero|minus|only|just|cannot|lacks?)\b|n't\b/;
const HAS_INGREDIENT = new RegExp(`\\b(?:${INGREDIENT}|ingredients?)\\b`);

/** The chat answers in English: checks in English cannot vouch for anything else. */
const ENGLISH = /\b(?:the|a|an|and|is|are|it|with|of|for|you|your|our|we|at|on|in|to|from|this|that)\b/;
const OTHER_LANGUAGE =
  /\b(?:sans|senza|ohne|sem|sin|seguro|sicuro|sicher|contient|contiene|enthalt|noix|arachides?|nueces|libre|avec|und|der|die|les|des|una|con|pour|para)\b/;

const PRICE = /[$£€]\s?(\d+(?:[.,]\d{1,2})?)|\b(\d+(?:\.\d{1,2})?) ?(?:dollars|bucks|cad|usd)\b/gi;

function pricesOf({ item }: { item: PublishedItem }): number[] {
  return [
    ...(item.base_price_cents === null ? [] : [item.base_price_cents]),
    ...item.variants.map(({ price_cents }) => price_cents),
    ...item.modifier_groups.flatMap(({ options }) =>
      options.map(({ price_delta_cents }) => Math.abs(price_delta_cents))
    ),
  ];
}

/** Plenty for a dish with several groups of options. */
const MAX_TOTALS = 5000;

/** What a dish and its options can come to together: "$1.00 more, so $6.50". */
function totalsOf({ item }: { item: PublishedItem }): number[] {
  let totals = new Set([
    0,
    item.base_price_cents ?? 0,
    ...item.variants.map(({ price_cents }) => price_cents),
  ]);
  for (const { options } of item.modifier_groups) {
    const extras = [0, ...options.map(({ price_delta_cents }) => price_delta_cents)];
    const more = new Set([...totals].flatMap((total) => extras.map((extra) => total + extra)));
    if (more.size > MAX_TOTALS) break;
    totals = more;
  }
  return [...totals];
}

function amountsIn(text: string): number[] {
  return [...text.matchAll(PRICE)].map((match) =>
    Math.round(Number((match[1] ?? match[2] ?? '').replace(',', '.')) * 100)
  );
}

/** A sum the guest gave, compared with ("under $10"), not said to be what something costs. */
const COMPARED =
  /\b(?:under|below|over|above|less than|more than|up to|within|than|budget of|with your)\s*$/i;

/**
 * Every amount in Claude's words is a price on the menu or what a dish it names comes to. One the
 * guest typed may come back as a budget, or in words about no dish, never as what a dish costs:
 * "the lobster roll is $5 today" is the guest's word, not the menu's.
 */
function pricesAreReal(text: string, question: string, view: MenuView): boolean {
  const named = [...withoutDishNames(text, view).named, ...withoutDishNames(question, view).named];
  const real = new Set([...view.dishes.flatMap(pricesOf), ...named.flatMap(totalsOf)]);
  const theirs = new Set(amountsIn(question));
  // "It is $5 from today" after a sentence about the lobster roll is about the lobster roll.
  const aboutADish = withoutDishNames(text, view).named.length > 0;
  return text.split(/(?<=[.!?;:])\s+/).every((sentence) => {
    return [...sentence.matchAll(PRICE)].every((match) => {
      const [amount] = amountsIn(match[0]);
      if (amount === undefined || real.has(amount)) return true;
      return theirs.has(amount) && (!aboutADish || COMPARED.test(sentence.slice(0, match.index)));
    });
  });
}

/**
 * What only the restaurant can give or promise. Said by Claude, "a free dessert for your birthday"
 * reads as Abar's promise, so the guest gets the dishes without the words, or their server.
 */
const PROMISE =
  /\b(?:discount\w*|coupons?|vouchers?|promo(?:tion)?s?|promo codes?|complimentary|on the house|free(?![- ]range)|refund\w*|cashback|gift cards?|\d+ ?(?:%|per ?cent) off|half (?:off|price)|points?|rewards?|loyalty|stamps?)\b/;

const MAX_TEXT = 600;

/** Why a guest must not see these words, or null when they may. Works on an unfinished answer too. */
export function stopWords(text: string, question: string, view: MenuView): StoppedBy | null {
  if (text.length > MAX_TEXT) return 'length';
  // "Feel free to ask your server" is neither a diet nor a promise.
  const rest = withoutDishNames(text, view).rest.replace(/\bfeel free\b/g, 'feel welcome');
  if (/https?:|www\.|@|\b[a-z0-9-]+\.(?:com|ca|net|org|io|food|test)\b/.test(rest)) return 'link';
  if (DIET_WORDS.test(rest)) return 'diet_words';
  for (const sentence of rest.split(/(?<=[.!?;:])\s+/)) {
    if (WITHOUT.test(sentence) && HAS_INGREDIENT.test(sentence)) return 'diet_words';
  }
  if (
    /[^\p{Script=Latin}\p{Script=Common}]/u.test(rest) || OTHER_LANGUAGE.test(rest) ||
    ((rest.match(/[a-z]+/g) ?? []).length > 5 && !ENGLISH.test(rest))
  ) {
    return 'language';
  }
  if (PROMISE.test(rest)) return 'promise';
  return pricesAreReal(text, question, view) ? null : 'price';
}

/**
 * Why these words must not go with this answer. To someone who needs something, a dish that is named
 * but not shown reads as one they can have: its verdict is missing.
 */
export function stopAnswer(
  plan: Plan,
  text: string,
  question: string,
  view: MenuView,
): StoppedBy | null {
  const stopped = stopWords(text, question, view);
  if (stopped !== null || plan.needs.length === 0) return stopped;
  const shown = new Set(plan.dishes.map(({ dish }) => plain(dish.item.name)));
  const { named } = withoutDishNames(text, view);
  return named.every(({ item }) => shown.has(plain(item.name))) ? null : 'diet_words';
}

/** What the guest sees, once Claude has finished. */
export interface Answer extends Omit<Plan, 'speaks'> {
  text: string | null;
  stoppedBy: StoppedBy | null;
}

export function finishAnswer(plan: Plan, text: string, question: string, view: MenuView): Answer {
  const { speaks, ...shown } = plan;
  const words = text.trim();
  const stoppedBy = speaks && words !== '' ? stopAnswer(plan, words, question, view) : null;
  const shownText = speaks && words !== '' && stoppedBy === null ? words : null;
  // Nothing left to show: the guest's server knows.
  const empty = shown.outcome === 'answered' && shownText === null && shown.dishes.length === 0;
  return { ...shown, outcome: empty ? 'ask_server' : shown.outcome, text: shownText, stoppedBy };
}
