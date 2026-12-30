import { json, methodNotAllowed } from '../_shared/http.ts';
import {
  ABOUT,
  type Answer,
  finishAnswer,
  type Outcome,
  type Plan,
  planAnswer,
  stopAnswer,
  type Topic,
  TOPICS,
} from './answer.ts';
import type { Backend, Begun, Refused } from './backend.ts';
import type { AskClaude, Reply } from './ask.ts';
import { type Draft, finishedSentences, readDraft } from './draft.ts';
import { buildMenuView, type MenuView, notAvailableNow, type Verdict } from './menu.ts';
import { buildPrompt } from './prompt.ts';
import { mergeNeeds, readQuestion } from './words.ts';

/**
 * POST /menu-chat with `{ restaurantSlug, sessionId, message }` (MenuChatInput in the shared
 * package). Answers with server-sent events, each `data: <ChatEvent as JSON>`:
 *
 * 1. `start`: the conversation's id, for the next question.
 * 2. `text`, any number: the next words of the answer, already checked. Dietary answers have none.
 * 3. `answer`: the whole answer. It replaces any words before it, so the last word is always this.
 *    Or `error`.
 *
 * No sentence a guest reads comes from here except Claude's own: an outcome, a verdict or an error
 * code is put into words by the web and the app, from the shared copy.
 */
export type ChatEvent =
  | { type: 'start'; session_id: string; questions_left: number; preferences: string[] }
  | { type: 'text'; text: string }
  | {
    type: 'answer';
    outcome: Outcome;
    topic: Topic | null;
    needs: string[];
    dishes: { id: string; verdict: Verdict | null }[];
    more: number;
    text: string | null;
    confirm: boolean;
    /** They asked about halal, and the restaurant says its whole menu is. */
    whole_menu_halal: boolean;
    halal_certified_by: string | null;
  }
  | { type: 'error'; code: 'unavailable' };

export interface Deps {
  backend: Backend;
  askClaude: AskClaude;
  /** Keys a caller may use. The secret one is only held by Abar's own web server. */
  keys: { publishable: readonly string[]; secret: readonly string[] };
  now: () => Date;
  /** Never given what a guest wrote. */
  logError: (what: string, error: unknown) => void;
}

const MAX_QUESTION = 500;
const MAX_BODY = 8000;
const ANSWER_TIMEOUT_MS = 30_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const REFUSED_STATUS: Record<Refused, number> = {
  unavailable: 404,
  daily_limit: 429,
  too_many_questions: 429,
  session_full: 429,
};

async function sameKey(given: string, known: readonly string[]): Promise<boolean> {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const hash = await digest(given);
  let same = false;
  for (const key of known) {
    const other = await digest(key);
    same = hash.reduce((difference, byte, index) => difference | (byte ^ other[index]!), 0) === 0 || same;
  }
  return same;
}

interface Input {
  slug: string;
  sessionId: string | null;
  question: string;
}

function readInput(body: string): Input | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { restaurantSlug, sessionId, message } = value as Record<string, unknown>;
  if (typeof restaurantSlug !== 'string' || restaurantSlug.length > 100 || !SLUG.test(restaurantSlug)) {
    return null;
  }
  if (sessionId !== null && (typeof sessionId !== 'string' || !UUID.test(sessionId))) return null;
  if (typeof message !== 'string') return null;
  const question = message.replace(/\s+/g, ' ').trim();
  if (question === '' || question.length > MAX_QUESTION) return null;
  return { slug: restaurantSlug, sessionId, question };
}

/**
 * Whose limits a question without an account counts towards. Abar's web server says who asked it;
 * anyone else is who the network says they are.
 */
function addressOf(request: Request, trusted: boolean): string | null {
  const { headers } = request;
  if (trusted) return headers.get('x-abar-client-address');
  return headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}

const isTopic = (topic: string | undefined): topic is Topic => TOPICS.some((known) => known === topic);

/** Claude's reading, once everything before the text is written. */
function planOf(draft: Draft | null, begun: Begun, view: MenuView, now: Date): Plan | null {
  if (draft === null || !isTopic(draft.topic) || draft.needs === undefined || draft.dishes === undefined) {
    return null;
  }
  const dishes = [...new Set(draft.dishes)].map((ref) => view.byRef.get(ref)).filter((dish) =>
    dish !== undefined
  );
  const about = ABOUT.find((known) => known === draft.about) ?? null;
  const lastShown = begun.history.map(({ item_ids }) =>
    item_ids.map((id) => view.byId.get(id)).filter((dish) => dish !== undefined)
  ).findLast((shown) => shown.length > 0);
  return planAnswer({ topic: draft.topic, about, needs: draft.needs, dishes }, {
    question: begun.question,
    earlier: begun.earlier_questions,
    prefs: begun.dietary_prefs,
    unavailable: new Set(notAvailableNow(view, now).map(({ dish }) => dish)),
    lastShown: lastShown ?? [],
  }, view);
}

const ASK_SERVER: Answer = {
  outcome: 'ask_server',
  topic: 'general',
  needs: [],
  dishes: [],
  more: 0,
  text: null,
  confirm: true,
  wholeMenuHalal: false,
  halalCertifiedBy: null,
  stoppedBy: null,
};

function answerOf(
  reply: Reply,
  plan: Plan | null,
  draft: Draft | null,
  question: string,
  view: MenuView,
): Answer {
  if (reply.ended === 'refusal') return { ...ASK_SERVER, outcome: 'refused' };
  if (plan === null) {
    // It stopped before saying anything usable. A dietary question stays one.
    return readQuestion(question).dietary ? { ...ASK_SERVER, topic: 'dietary' } : ASK_SERVER;
  }
  // Words cut off halfway are not shown.
  return finishAnswer(plan, reply.ended === 'end' ? draft?.text ?? '' : '', question, view);
}

/** What the log, and Claude in the next question, gets to see of an answer. */
function recordOf(answer: Answer): string {
  if (answer.text !== null) return answer.text;
  if (answer.dishes.length === 0) return '';
  const named = (verdict: Verdict | null) =>
    answer.dishes.filter((shown) => shown.verdict === verdict).map(({ dish }) => dish.item.name).join(', ');
  return [
    answer.needs.length > 0 ? `(The app answered from the menu's tags for ${answer.needs.join(', ')}.` : '(',
    named('fits') === '' ? '' : `Confirmed: ${named('fits')}.`,
    named('conflicts') === '' ? '' : `Listed as not suitable: ${named('conflicts')}.`,
    named('ask') === '' ? '' : `To ask the server about: ${named('ask')}.`,
    named(null) === '' ? '' : `Dishes shown: ${named(null)}.`,
  ].filter((part) => part !== '').join(' ').replace('( ', '(') + ')';
}

async function converse(
  begun: Begun,
  view: MenuView,
  deps: Deps,
  send: (event: ChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const started = deps.now();
  const earlier = mergeNeeds(...begun.earlier_questions.map(readQuestion).filter(({ allergy }) => allergy));
  const prompt = buildPrompt(view, {
    question: begun.question,
    history: begun.history,
    prefs: begun.dietary_prefs,
    needsSoFar: [...earlier.diets, ...earlier.avoid],
  }, started);

  let plan: Plan | null = null;
  let sent = '';
  let stopped = false;
  const onJson = (soFar: string) => {
    const draft = readDraft(soFar);
    plan ??= draft?.text ? planOf(draft, begun, view, started) : null;
    if (plan?.speaks !== true || stopped || draft === null) return;
    const ready = finishedSentences(draft.text);
    if (ready.length <= sent.length) return;
    stopped = stopAnswer(plan, ready, begun.question, view) !== null;
    if (stopped) return;
    send({ type: 'text', text: ready.slice(sent.length) });
    sent = ready;
  };

  const reply = await deps.askClaude(prompt, onJson, signal);
  const draft = readDraft(reply.json);
  const answer = answerOf(reply, planOf(draft, begun, view, started), draft, begun.question, view);
  send({
    type: 'answer',
    outcome: answer.outcome,
    topic: answer.topic,
    needs: answer.needs,
    dishes: answer.dishes.map(({ dish, verdict }) => ({ id: dish.id, verdict })),
    more: answer.more,
    text: answer.text,
    confirm: answer.confirm,
    whole_menu_halal: answer.wholeMenuHalal,
    halal_certified_by: answer.halalCertifiedBy,
  });
  await deps.backend.finish({
    questionId: begun.question_id,
    outcome: answer.outcome,
    topic: answer.topic,
    answer: answer.outcome === 'answered' ? recordOf(answer) : '',
    itemIds: answer.dishes.map(({ dish }) => dish.id),
    stoppedBy: answer.stoppedBy,
    model: reply.model,
    usage: reply.usage,
    durationMs: deps.now().getTime() - started.getTime(),
  }).catch((error: unknown) => deps.logError('Keeping an answer', error));
}

export async function handleMenuChat(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed(['POST']);

  const key = request.headers.get('apikey') ?? '';
  const trusted = await sameKey(key, deps.keys.secret);
  if (!trusted && !(await sameKey(key, deps.keys.publishable))) {
    return json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = await request.text();
  const input = body.length > MAX_BODY ? null : readInput(body);
  if (input === null) return json({ error: 'bad_request' }, { status: 400 });

  let begun: Begun;
  let view: MenuView;
  try {
    const token = /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    const userId = token === undefined ? null : await deps.backend.userId(token);
    // Not treated as someone without an account: their saved allergies would silently not count.
    if (token !== undefined && userId === null) return json({ error: 'signed_out' }, { status: 401 });

    const menu = await deps.backend.menu(input.slug);
    if (menu === null) return json({ error: 'unavailable' }, { status: 404 });
    view = buildMenuView(menu);
    if (view.dishes.length === 0) return json({ error: 'unavailable' }, { status: 404 });
    const result = await deps.backend.begin({
      slug: input.slug,
      userId,
      address: addressOf(request, trusted),
      sessionId: input.sessionId,
      question: input.question,
    });
    if (!result.ok) return json({ error: result.error }, { status: REFUSED_STATUS[result.error] ?? 503 });
    begun = result;
  } catch (error) {
    deps.logError('Starting a question', error);
    return json({ error: 'unavailable' }, { status: 503 });
  }

  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(ANSWER_TIMEOUT_MS)]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      send({
        type: 'start',
        session_id: begun.session_id,
        questions_left: begun.questions_left,
        preferences: begun.dietary_prefs,
      });
      try {
        await converse(begun, view, deps, send, signal);
      } catch (error) {
        if (!stop.signal.aborted) {
          deps.logError('Answering a question', error);
          send({ type: 'error', code: 'unavailable' });
        }
      }
      if (!stop.signal.aborted) controller.close();
    },
    // The guest closed the chat: no need to pay for the rest of the answer.
    cancel() {
      stop.abort();
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
