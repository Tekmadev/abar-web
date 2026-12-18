/**
 * What a guest is shown. Claude reads the question and picks dishes; this decides the rest, in code
 * (build plan 9.3; CLAUDE.md: allergen data only when the owner confirmed it, otherwise "Ask
 * staff").
 *
 * Claude never writes a word about a diet or an allergen that a guest sees. A dietary question is
 * answered from the menu's confirmed tags: each dish fits, conflicts, or is one to ask about, and
 * the web and the app say so in their own fixed words. Checking Claude's sentences instead was
 * tried first and let too much through ("Everything else is fine", or just "No").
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
  verdictOf,
} from './menu.ts';
import { DIET, INGREDIENT, mergeNeeds, needsOf, plain, readQuestion } from './words.ts';

export type Topic = 'general' | 'dietary' | 'recommendation' | 'off_topic';
export const TOPICS: readonly Topic[] = ['general', 'dietary', 'recommendation', 'off_topic'];

export type Outcome = 'answered' | 'ask_server' | 'off_topic' | 'refused';
/** Why Claude's words were left out (chat_messages.stopped_by). */
export type StoppedBy = 'diet_words' | 'price' | 'link' | 'language' | 'length';

/** How Claude read the question. */
export interface Reading {
  topic: Topic;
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

/** Dishes the question is about: named in full, or picked by Claude and named in part ("the Alfredo"). */
function namedIn(question: string, picked: readonly Dish[], view: MenuView): Dish[] {
  const { rest, named } = withoutDishNames(question, view);
  const words = new Set((rest.match(/[a-z]{4,}/g) ?? []).map((word) => word.replace(/s$/, '')));
  const inPart = picked.filter(({ item }) =>
    (plain(item.name).match(/[a-z]{4,}/g) ?? []).some((word) =>
      !COMMON_WORDS.test(word) && !new RegExp(`^(?:${DIET})$`).test(word) && words.has(word.replace(/s$/, ''))
    )
  );
  return [...new Set([...named, ...inPart])];
}

export function planAnswer(reading: Reading, asking: Asking, view: MenuView): Plan {
  const asked = readQuestion(withoutDishNames(asking.question, view).rest);
  const allergies = asking.earlier.map((question) => readQuestion(withoutDishNames(question, view).rest))
    .filter(({ allergy }) => allergy);
  const needs = mergeNeeds(asked, needsOf(reading.needs), needsOf(asking.prefs), ...allergies);
  const codes: TagCode[] = [...needs.diets, ...needs.avoid];
  const dietary = asked.dietary || reading.topic === 'dietary' || reading.needs.length > 0;
  const topic: Topic = dietary || asked.health ? 'dietary' : reading.topic;

  const plan = (outcome: Outcome, dishes: ShownDish[], { more = 0, speaks = false } = {}): Plan => ({
    outcome,
    topic,
    needs: codes,
    dishes,
    more,
    speaks,
    confirm: topic === 'dietary' || dishes.some(({ dish }) => hasDietaryFacts(dish)),
  });
  const judged = (dish: Dish): ShownDish => ({
    dish,
    verdict: codes.length === 0 ? null : verdictOf(dish.facts, needs),
  });

  if (asked.health) return plan('ask_server', []);
  if (topic === 'off_topic') return plan('off_topic', []);

  const named = namedIn(asking.question, reading.dishes, view);
  if (!dietary) {
    const dishes = reading.dishes.map(judged).filter(({ dish, verdict }) =>
      verdict !== 'conflicts' || named.includes(dish)
    ).slice(0, MAX_DISHES);
    // Praise for a dish someone may not be able to eat reads as "you can have this".
    const strict = topic === 'recommendation' || allergies.length > 0;
    const speaks = !strict ||
      (dishes.length === reading.dishes.length &&
        dishes.every(({ verdict }) => verdict === null || verdict === 'fits'));
    return plan('answered', dishes, { speaks });
  }

  // "Does the Alfredo have dairy?"
  if (named.length > 0) return plan('answered', named.slice(0, MAX_DISHES).map(judged));
  // "What is in it?", about a dish Claude understood from the conversation.
  if (codes.length === 0) {
    return reading.dishes.length > 0
      ? plan('answered', reading.dishes.slice(0, MAX_DISHES).map(judged))
      : plan('ask_server', []);
  }
  // "What can I have?": the ones Claude picked if any fit, otherwise the whole menu.
  const orderable = view.dishes.filter((dish) => !asking.unavailable.has(dish)).map(judged);
  const fitting = orderable.filter(({ verdict }) => verdict === 'fits');
  if (fitting.length > 0) {
    const picked = fitting.filter(({ dish }) => reading.dishes.includes(dish));
    const dishes = (picked.length > 0 ? picked : fitting).slice(0, MAX_DISHES);
    return plan('answered', dishes, { more: fitting.length - dishes.length });
  }
  // Nothing is confirmed: say which dishes to stay away from. The rest are to ask about.
  const conflicts = orderable.filter(({ verdict }) => verdict === 'conflicts');
  return conflicts.length > 0 && conflicts.length <= MAX_DISHES
    ? plan('answered', conflicts)
    : plan('ask_server', []);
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

function amountsIn(text: string): number[] {
  return [...text.matchAll(PRICE)].map((match) =>
    Math.round(Number((match[1] ?? match[2] ?? '').replace(',', '.')) * 100)
  );
}

const MAX_TEXT = 600;

/** Why a guest must not see these words, or null when they may. Works on an unfinished answer too. */
export function stopWords(text: string, question: string, view: MenuView): StoppedBy | null {
  if (text.length > MAX_TEXT) return 'length';
  const { rest } = withoutDishNames(text, view);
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
  const real = new Set([...view.dishes.flatMap(pricesOf), ...amountsIn(question)]);
  return amountsIn(text).every((amount) => real.has(amount)) ? null : 'price';
}

/** What the guest sees, once Claude has finished. */
export interface Answer extends Omit<Plan, 'speaks'> {
  text: string | null;
  stoppedBy: StoppedBy | null;
}

export function finishAnswer(plan: Plan, text: string, question: string, view: MenuView): Answer {
  const { speaks, ...shown } = plan;
  const words = text.trim();
  const stoppedBy = speaks && words !== '' ? stopWords(words, question, view) : null;
  const shownText = speaks && words !== '' && stoppedBy === null ? words : null;
  // Nothing left to show: the guest's server knows.
  const empty = shown.outcome === 'answered' && shownText === null && shown.dishes.length === 0;
  return { ...shown, outcome: empty ? 'ask_server' : shown.outcome, text: shownText, stoppedBy };
}
