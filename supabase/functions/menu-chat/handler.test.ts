import { assertEquals } from 'jsr:@std/assert@1';
import type { Backend, Begun, Finished } from './backend.ts';
import type { AskClaude, Reply } from './ask.ts';
import { type ChatEvent, type Deps, handleMenuChat } from './handler.ts';
import type { Prompt } from './prompt.ts';
import { demoDish, demoMenus } from './testing.ts';

const SESSION = '0b0e7c52-5d0a-4a53-9d6e-5f1f3c1d2a01';
const usage = { input: 40, cacheRead: 2000, cacheWrite: 0, output: 90 };
const ref = (name: string) => demoDish('bella-casa', name).ref;
const id = (name: string) => demoDish('bella-casa', name).id;

interface Setup {
  /** What Claude writes. */
  says?: Record<string, unknown> | string;
  ended?: Reply['ended'];
  fails?: boolean;
  begun?: Partial<Begun> | { ok: false; error: 'daily_limit' | 'unavailable' };
  beginFails?: boolean;
}

function setUp({ says = '', ended = 'end', fails = false, begun = {}, beginFails = false }: Setup = {}) {
  const seen = {
    asked: [] as unknown[],
    prompts: [] as Prompt[],
    finished: [] as Finished[],
    errors: [] as string[],
  };
  const backend: Backend = {
    userId: (token) => Promise.resolve(token === 'guest-token' ? 'user-1' : null),
    menu: (slug) => Promise.resolve(demoMenus.find((demo) => demo.slug === slug)?.menu ?? null),
    begin: (asked) => {
      seen.asked.push(asked);
      if (beginFails) return Promise.reject(new Error('down'));
      if ('ok' in begun && begun.ok === false) return Promise.resolve(begun);
      return Promise.resolve({
        ok: true,
        session_id: SESSION,
        question_id: 'question-1',
        question: asked.question,
        questions_left: 19,
        dietary_prefs: [],
        earlier_questions: [],
        history: [],
        ...begun,
      } as Begun);
    },
    finish: (finished) => {
      seen.finished.push(finished);
      return Promise.resolve();
    },
  };
  const askClaude: AskClaude = (prompt, onJson) => {
    seen.prompts.push(prompt);
    if (fails) return Promise.reject(new Error('overloaded'));
    const json = typeof says === 'string' ? says : JSON.stringify(says);
    for (let end = 7; end < json.length + 7; end += 7) onJson(json.slice(0, end));
    return Promise.resolve({ json, ended, model: 'the-model', usage });
  };
  const deps: Deps = {
    backend,
    askClaude,
    keys: { publishable: ['sb_publishable_test'], secret: ['sb_secret_test'] },
    // A Friday evening in Toronto.
    now: () => new Date('2026-12-18T23:30:00Z'),
    logError: (what) => seen.errors.push(what),
  };
  return { deps, seen };
}

function ask(
  message: unknown,
  headers: Record<string, string> = {},
  more: Record<string, unknown> = {},
): Request {
  return new Request('http://localhost/menu-chat', {
    method: 'POST',
    headers: { apikey: 'sb_publishable_test', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ restaurantSlug: 'bella-casa', sessionId: null, message, ...more }),
  });
}

async function eventsOf(response: Response): Promise<ChatEvent[]> {
  assertEquals(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  return (await response.text()).split('\n\n').filter((part) => part !== '').map((part) =>
    JSON.parse(part.replace(/^data: /, '')) as ChatEvent
  );
}

Deno.test('streams checked sentences, then the whole answer, and keeps it', async () => {
  const text = 'The Margherita is a favourite. It is $18.00.';
  const { deps, seen } = setUp({
    says: { topic: 'recommendation', needs: [], dishes: [ref('Margherita'), 'd999'], text },
  });
  const events = await eventsOf(await handleMenuChat(ask("  What's   good? "), deps));
  assertEquals(events, [
    { type: 'start', session_id: SESSION, questions_left: 19, preferences: [] },
    { type: 'text', text: 'The Margherita is a favourite.' },
    {
      type: 'answer',
      outcome: 'answered',
      topic: 'recommendation',
      needs: [],
      // A dish that is not on the menu is dropped.
      dishes: [{ id: id('Margherita'), verdict: null }],
      more: 0,
      text,
      confirm: true,
      whole_menu_halal: false,
      halal_certified_by: null,
    },
  ]);
  assertEquals(seen.asked, [{
    slug: 'bella-casa',
    userId: null,
    address: null,
    sessionId: null,
    question: "What's good?",
  }]);
  assertEquals(seen.finished, [{
    questionId: 'question-1',
    outcome: 'answered',
    topic: 'recommendation',
    answer: text,
    itemIds: [id('Margherita')],
    stoppedBy: null,
    model: 'the-model',
    usage,
    durationMs: 0,
  }]);
});

Deno.test('a dietary answer never streams or shows a word Claude wrote', async () => {
  const { deps, seen } = setUp({
    says: {
      topic: 'general',
      needs: [],
      dishes: [ref('Margherita')],
      text: 'Good news. The Margherita is nut-free. Enjoy!',
    },
  });
  const events = await eventsOf(await handleMenuChat(ask('Is the Margherita nut-free?'), deps));
  assertEquals(events.map(({ type }) => type), ['start', 'answer']);
  assertEquals(events[1], {
    type: 'answer',
    outcome: 'answered',
    topic: 'dietary',
    needs: ['peanut', 'tree_nut'],
    dishes: [{ id: id('Margherita'), verdict: 'ask' }],
    more: 0,
    text: null,
    confirm: true,
    whole_menu_halal: false,
    halal_certified_by: null,
  });
  assertEquals(
    seen.finished[0]?.answer,
    "(The app answered from the menu's tags for peanut, tree_nut. To ask the server about: Margherita.)",
  );
});

Deno.test('a claim halfway through stops the words, and the answer takes back the ones before it', async () => {
  const { deps, seen } = setUp({
    says: {
      topic: 'recommendation',
      needs: [],
      dishes: [ref('Margherita')],
      text: 'Try the Margherita. It has no nuts. It is lovely.',
    },
  });
  const events = await eventsOf(await handleMenuChat(ask('What is good?'), deps));
  assertEquals(events.map((event) => event.type === 'text' ? event.text : event.type), [
    'start',
    'Try the Margherita.',
    'answer',
  ]);
  const last = events.at(-1);
  assertEquals(last?.type === 'answer' ? last.text : undefined, null);
  assertEquals(seen.finished[0]?.stoppedBy, 'diet_words');
});

Deno.test('saved needs and an allergy from any earlier question count', async () => {
  const { deps, seen } = setUp({
    says: {
      topic: 'recommendation',
      needs: [],
      dishes: [ref('Cannoli'), ref('Burrata')],
      text: 'Both are lovely.',
    },
    begun: {
      dietary_prefs: ['gluten_free'],
      earlier_questions: ["I'm allergic to nuts", 'Thanks'],
      history: [{ question: 'Thanks', answer: '', outcome: 'off_topic', item_ids: [] }],
    },
  });
  const events = await eventsOf(await handleMenuChat(ask("What's for dessert?"), deps));
  const last = events.at(-1);
  if (last?.type !== 'answer') throw new Error('No answer');
  assertEquals([last.needs, last.dishes, last.text], [
    ['gluten_free', 'peanut', 'tree_nut'],
    [{ id: id('Burrata'), verdict: 'ask' }],
    null,
  ]);
  const turns = seen.prompts[0]!.turns;
  assertEquals(turns.map(({ role }) => role), ['user', 'assistant', 'user', 'system']);
  assertEquals(
    turns.at(-1)!.text,
    'It is Friday 18:30 at the restaurant. Cannot be ordered right now: ' +
      `${ref('Panino caprese')} (not served at this time), ${
        ref('Pasta del giorno')
      } (not served at this time). ` +
      "Saved on the guest's account: gluten_free. The guest said earlier what they need: peanut, tree_nut.",
  );
});

Deno.test('the menu comes before the question, and stays the same from one question to the next', async () => {
  const { deps, seen } = setUp({ says: { topic: 'off_topic', needs: [], dishes: [], text: '' } });
  await (await handleMenuChat(ask('One?'), deps)).text();
  await (await handleMenuChat(ask('Two?'), { ...deps, now: () => new Date('2026-12-19T17:00:00Z') })).text();
  assertEquals(seen.prompts[0]!.system, seen.prompts[1]!.system);
  assertEquals(seen.prompts[0]!.system.includes('Quattro formaggi'), true);
  // Ids are for the app: Claude sees short refs.
  assertEquals(seen.prompts[0]!.system.includes(id('Margherita')), false);
});

Deno.test('a refusal, an answer cut short and nonsense send the guest to their server', async () => {
  const outcome = async (setup: Setup, question = 'What is good?') => {
    const last = (await eventsOf(await handleMenuChat(ask(question), setUp(setup).deps))).at(-1);
    return last?.type === 'answer' ? [last.outcome, last.topic, last.dishes.length, last.text] : last;
  };
  assertEquals(await outcome({ ended: 'refusal' }), ['refused', 'general', 0, null]);
  assertEquals(await outcome({ says: 'Sure! The Margherita.' }), ['ask_server', 'general', 0, null]);
  assertEquals(await outcome({ says: '{"topic":"dietary","ne', ended: 'cut' }, 'Any nuts?'), [
    'ask_server',
    'dietary',
    0,
    null,
  ]);
  // The dishes were complete, so they still show. The sentence was not.
  const cut = `{"topic":"general","needs":[],"dishes":["${ref('Caesar')}"],"text":"The Caesar is`;
  assertEquals(await outcome({ says: cut, ended: 'cut' }), ['answered', 'general', 1, null]);
});

Deno.test('when Claude cannot be reached the chat says so, and logs no words', async () => {
  const { deps, seen } = setUp({ fails: true });
  const events = await eventsOf(await handleMenuChat(ask('What is good?'), deps));
  assertEquals(events.at(-1), { type: 'error', code: 'unavailable' });
  assertEquals([seen.errors, seen.finished], [['Answering a question'], []]);
});

Deno.test('limits and unknown restaurants answer with a code', async () => {
  const limited = await handleMenuChat(ask('Hi'), setUp({ begun: { ok: false, error: 'daily_limit' } }).deps);
  assertEquals([limited.status, await limited.json()], [429, { error: 'daily_limit' }]);
  const unknown = await handleMenuChat(ask('Hi', {}, { restaurantSlug: 'nowhere' }), setUp().deps);
  assertEquals([unknown.status, await unknown.json()], [404, { error: 'unavailable' }]);
  const down = await handleMenuChat(ask('Hi'), setUp({ beginFails: true }).deps);
  assertEquals([down.status, await down.json()], [503, { error: 'unavailable' }]);
});

Deno.test('refuses unknown keys, other methods and malformed questions', async () => {
  const { deps, seen } = setUp();
  const status = async (request: Request) => (await handleMenuChat(request, deps)).status;
  assertEquals(await status(ask('Hi', { apikey: 'sb_publishable_other' })), 401);
  assertEquals(await status(ask('Hi', { apikey: '' })), 401);
  assertEquals(await status(new Request('http://localhost/menu-chat')), 405);
  for (const message of ['', '   ', 'a'.repeat(501), 4, null]) assertEquals(await status(ask(message)), 400);
  assertEquals(await status(ask('Hi', {}, { restaurantSlug: '../x' })), 400);
  assertEquals(await status(ask('Hi', {}, { sessionId: 'mine' })), 400);
  assertEquals(seen.asked, []);
});

Deno.test('a guest is known by their token, and a bad one is not taken for nobody', async () => {
  const { deps, seen } = setUp({ says: { topic: 'off_topic', needs: [], dishes: [], text: '' } });
  await (await handleMenuChat(ask('Hi', { authorization: 'Bearer guest-token' }), deps)).text();
  assertEquals((seen.asked[0] as { userId: string }).userId, 'user-1');
  const expired = await handleMenuChat(ask('Hi', { authorization: 'Bearer old' }), deps);
  assertEquals([expired.status, await expired.json()], [401, { error: 'signed_out' }]);
});

Deno.test("only Abar's web server may say whose address a question came from", async () => {
  const { deps, seen } = setUp({ says: { topic: 'off_topic', needs: [], dishes: [], text: '' } });
  const headers = { 'x-abar-client-address': '192.0.2.1', 'cf-connecting-ip': '198.51.100.7' };
  await (await handleMenuChat(ask('Hi', headers), deps)).text();
  await (await handleMenuChat(ask('Hi', { ...headers, apikey: 'sb_secret_test' }), deps)).text();
  assertEquals(seen.asked.map((asked) => (asked as { address: string }).address), [
    '198.51.100.7',
    '192.0.2.1',
  ]);
});

Deno.test('closing the chat stops the answer', async () => {
  const { deps, seen } = setUp();
  let stopped = false;
  const response = await handleMenuChat(ask('What is good?'), {
    ...deps,
    askClaude: (_prompt, _onJson, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          stopped = true;
          reject(new Error('aborted'));
        });
      }),
  });
  const reader = response.body!.getReader();
  await reader.read();
  await reader.cancel();
  assertEquals([stopped, seen.errors], [true, []]);
});

Deno.test('"it" is the dish shown last, from the conversation the database keeps', async () => {
  const past = (question: string, dishes: string[]) => ({
    question,
    answer: 'It is a favourite.',
    outcome: 'answered',
    // A dish taken off the menu since then is left out.
    item_ids: [...dishes.map(id), '00000000-0000-4000-8000-000000000000'],
  });
  const { deps } = setUp({
    says: { topic: 'dietary', about: 'dishes', needs: ['gluten'], dishes: [], text: '' },
    begun: {
      history: [
        past('And the Burrata?', ['Burrata']),
        past('Is the Caesar big?', ['Caesar']),
        past('Thanks', []),
      ],
    },
  });
  const answer = (await eventsOf(await handleMenuChat(ask('Does it have gluten?'), deps))).at(-1);
  assertEquals(answer?.type === 'answer' && answer.dishes, [{ id: id('Caesar'), verdict: 'conflicts' }]);
});

Deno.test('says that a menu is halal and who certified it, in no words of its own', async () => {
  const { deps, seen } = setUp({
    says: { topic: 'dietary', needs: ['halal'], dishes: [], text: 'Yes, everything is halal!' },
  });
  const menu = deps.backend.menu;
  deps.backend.menu = async (slug) => {
    const found = await menu(slug);
    if (found === null) return null;
    return { ...found, whole_menu_halal: true, halal_certified_by: 'Example Halal Board' };
  };
  const events = await eventsOf(await handleMenuChat(ask('Is the food halal?'), deps));
  assertEquals(events.map(({ type }) => type), ['start', 'answer']);
  const answer = events[1] as ChatEvent & { type: 'answer' };
  assertEquals(answer.whole_menu_halal, true);
  assertEquals([answer.halal_certified_by, answer.text], ['Example Halal Board', null]);
  assertEquals([...new Set(answer.dishes.map(({ verdict }) => verdict))], ['fits']);
  // Claude reads the menu as before: that it is halal is not for it to say.
  assertEquals(seen.prompts[0]?.system.includes('Example Halal Board'), false);
});
