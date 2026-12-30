/**
 * The menu chat's answers as the web and the app receive them: the events the `menu-chat` Edge
 * Function streams (supabase/functions/menu-chat/handler.ts), read without zod so a diner page
 * stays light. Anything that does not have the expected shape is left out, never guessed.
 */

import type { TagCode } from './constants';
import { TAG_CODES, tagKind } from './constants';
import { t, tPlural } from './copy';

/** How a dish stands with what the guest needs. `ask`: the menu cannot say. */
export type ChatVerdict = 'fits' | 'conflicts' | 'ask';

export interface ChatDish {
  /** An item on the published menu. */
  readonly id: string;
  /** Null when no diet or allergen was asked about. */
  readonly verdict: ChatVerdict | null;
}

/**
 * - `answered`: dishes, words, or both.
 * - `ask_server`: the menu cannot say.
 * - `off_topic`: not about this menu.
 * - `refused`: the assistant declined.
 */
export type ChatOutcome = 'answered' | 'ask_server' | 'off_topic' | 'refused';

export interface ChatAnswer {
  readonly outcome: ChatOutcome;
  /** The diets and allergens it was judged by: asked about, said earlier, or saved. */
  readonly needs: readonly TagCode[];
  readonly dishes: readonly ChatDish[];
  /** How many more dishes on the menu fit. */
  readonly more: number;
  /** The assistant's own words. Null for anything about diets or allergens. */
  readonly text: string | null;
  /** Show the allergen disclaimer and "Confirm with your server". */
  readonly confirm: boolean;
  /**
   * They asked about halal, and the restaurant says its whole menu is. `chatAnswerText` puts it
   * into words, with who certified it if the restaurant told.
   */
  readonly wholeMenuHalal: boolean;
  readonly halalCertifiedBy: string | null;
}

/**
 * Why there is no answer. `session_full`: this conversation is over, a new one can start.
 * `daily_limit`, `too_many_questions`: no more for now. `signed_out`: the sign-in has ended.
 */
export type ChatErrorCode =
  'unavailable' | 'daily_limit' | 'too_many_questions' | 'session_full' | 'signed_out';

const ERROR_CODES: readonly ChatErrorCode[] = [
  'unavailable',
  'daily_limit',
  'too_many_questions',
  'session_full',
  'signed_out',
];

export type ChatEvent =
  | {
      readonly type: 'start';
      readonly sessionId: string;
      readonly questionsLeft: number;
      /** Saved on the guest's account ("Gluten-free on"). */
      readonly preferences: readonly TagCode[];
    }
  /** The next words. The `answer` that follows replaces them all. */
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'answer'; readonly answer: ChatAnswer }
  | { readonly type: 'error'; readonly code: ChatErrorCode };

const OUTCOMES: readonly ChatOutcome[] = ['answered', 'ask_server', 'off_topic', 'refused'];
const VERDICTS: readonly ChatVerdict[] = ['fits', 'conflicts', 'ask'];

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const words = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
const tagCodes = (value: unknown): TagCode[] =>
  TAG_CODES.filter((code) => list(value).includes(code));

/** The code in a refused question's JSON body, `{ "error": "daily_limit" }`. */
export function chatErrorCode(body: unknown): ChatErrorCode {
  const code = isFields(body) ? body.error : undefined;
  return ERROR_CODES.find((known) => known === code) ?? 'unavailable';
}

export function readChatEvent(json: string): ChatEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isFields(value)) return null;
  switch (value.type) {
    case 'start':
      if (typeof value.session_id !== 'string') return null;
      return {
        type: 'start',
        sessionId: value.session_id,
        questionsLeft: count(value.questions_left),
        preferences: tagCodes(value.preferences),
      };
    case 'text':
      return typeof value.text === 'string' ? { type: 'text', text: value.text } : null;
    case 'answer': {
      const outcome = OUTCOMES.find((known) => known === value.outcome);
      if (outcome === undefined) return null;
      const dishes = list(value.dishes).flatMap((dish): ChatDish[] => {
        if (!isFields(dish) || typeof dish.id !== 'string') return [];
        // A verdict this version does not know is one to ask about.
        const verdict =
          dish.verdict === null
            ? null
            : (VERDICTS.find((known) => known === dish.verdict) ?? 'ask');
        return [{ id: dish.id, verdict }];
      });
      return {
        type: 'answer',
        answer: {
          outcome,
          needs: tagCodes(value.needs),
          dishes,
          more: count(value.more),
          text: words(value.text),
          confirm: value.confirm !== false,
          wholeMenuHalal: value.whole_menu_halal === true,
          halalCertifiedBy: words(value.halal_certified_by),
        },
      };
    }
    case 'error':
      return {
        type: 'error',
        code: ERROR_CODES.find((known) => known === value.code) ?? 'unavailable',
      };
    default:
      return null;
  }
}

/**
 * Turns a stream's text, in whatever pieces it arrives, into events. Call the returned function
 * with each piece; it gives the events that are complete.
 */
export function chatEventReader(): (piece: string) => ChatEvent[] {
  let rest = '';
  return (piece) => {
    const parts = (rest + piece).replaceAll('\r\n', '\n').split('\n\n');
    rest = parts.pop() ?? '';
    return parts.flatMap((part) => {
      const data = part
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      const event = data === '' ? null : readChatEvent(data);
      return event === null ? [] : [event];
    });
  };
}

/** "Gluten-free", or "No peanuts" for an allergen to avoid. */
export function chatNeedLabel(code: TagCode): string {
  const label = t(`tags.${code}`);
  return tagKind(code) === 'allergen'
    ? t('tagStatus.free_of', { tag: label.toLowerCase() })
    : label;
}

export interface ChatDishGroup {
  readonly verdict: ChatVerdict | null;
  /** The line above the dishes, or null when the assistant's words introduce them. */
  readonly title: string | null;
  readonly dishes: readonly ChatDish[];
}

/**
 * An answer's dishes as the web and the app both show them: the ones that fit, then the ones that
 * do not, then the ones to ask about, each under its own line. Dishes that nothing was asked of
 * come first.
 */
export function chatDishGroups(answer: ChatAnswer): ChatDishGroup[] {
  return ([null, 'fits', 'conflicts', 'ask'] as const).flatMap((verdict) => {
    const dishes = answer.dishes.filter((dish) => dish.verdict === verdict);
    if (dishes.length === 0) return [];
    const title =
      verdict === null
        ? answer.text === null
          ? t('chat.dishes')
          : null
        : t(`chat.verdicts.${verdict}`);
    return [{ verdict, title, dishes }];
  });
}

/** That a whole menu is halal, as the restaurant's own word, or null when nobody asked. */
function halalText({ wholeMenuHalal, halalCertifiedBy }: ChatAnswer): string | null {
  if (!wholeMenuHalal) return null;
  if (halalCertifiedBy === null) return t('chat.allHalal');
  // "Example Foods Inc." brings a full stop of its own.
  const certifier = halalCertifiedBy.replace(/\.$/, '');
  return `${t('chat.allHalal')} ${t('chat.allHalalCertified', { certifier })}`;
}

/** What an answer opens with: the assistant's own words, a fixed sentence, or nothing. */
export function chatAnswerText(answer: ChatAnswer): string | null {
  const halal = halalText(answer);
  switch (answer.outcome) {
    case 'answered':
      return answer.text ?? halal ?? (answer.dishes.length === 0 ? t('chat.askServer') : null);
    case 'ask_server':
      return halal === null ? t('chat.askServer') : `${halal} ${t('chat.askServerElse')}`;
    case 'off_topic':
      return t('chat.offTopic');
    case 'refused':
      return t('chat.refused');
  }
}

/** The line under an answer's dishes: how many more fit, or who to ask about the rest. */
export function chatClosingText(answer: ChatAnswer): string | null {
  if (answer.more > 0) return tPlural('chat.more', answer.more);
  const shown = (verdict: ChatVerdict) => answer.dishes.some((dish) => dish.verdict === verdict);
  return shown('conflicts') && !shown('fits') && !shown('ask') ? t('chat.otherDishes') : null;
}

/** Why a question has no answer, in words. */
export function chatErrorText(code: ChatErrorCode): string {
  switch (code) {
    case 'daily_limit':
    case 'too_many_questions':
      return t('chat.limitReached');
    case 'session_full':
      return t('chat.full');
    case 'signed_out':
      return t('chat.signedOut');
    case 'unavailable':
      return t('chat.error');
  }
}
