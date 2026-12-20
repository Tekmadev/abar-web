/**
 * The menu chat in the Supabase stand-in (supabase-mock.ts): the real `menu-chat` Edge Function
 * (supabase/functions/menu-chat/handler.ts), so the pages are tested against its own rules, with
 * two parts played here. Claude reads a question by looking for a few words, and the limits and
 * the log are kept in memory. Nothing is sent to Claude.
 *
 * - A dish's name: that dish. "popular": three dishes, introduced in two sentences.
 * - "weather": not about the menu. "break": the answer never comes.
 * - "last question": the conversation is full after it.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { CHAT_MAX_MESSAGES_PER_SESSION } from '@tekmadev/abar-shared/constants';
import type { PublishedMenu } from '@tekmadev/abar-shared/schemas';

import { handleMenuChat } from '../../../supabase/functions/menu-chat/handler.ts';
import { buildMenuView, type MenuView } from '../../../supabase/functions/menu-chat/menu.ts';

export interface ChatMockDeps {
  keys: { publishable: readonly string[]; secret: readonly string[] };
  menuOf: (slug: string) => PublishedMenu | null;
  /** The diner an access token belongs to, and the needs saved on their account. */
  dinerOf: (accessToken: string) => { id: string; preferences: string[] } | null;
}

interface Draft {
  topic: string;
  needs: string[];
  dishes: string[];
  text: string;
}

/** How long the stand-in "thinks", and between two pieces of an answer. */
const THINKING_MS = 400;
const PIECE_MS = 25;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function readAs(question: string, view: MenuView): Draft {
  const asked = question.toLowerCase();
  if (asked.includes('weather')) return { topic: 'off_topic', needs: [], dishes: [], text: '' };
  const named = view.dishes.filter(({ item }) => asked.includes(item.name.toLowerCase()));
  if (asked.includes('popular')) {
    const popular = view.dishes.filter(({ item }) => item.badges.includes('popular')).slice(0, 3);
    return {
      topic: 'recommendation',
      needs: [],
      dishes: popular.map(({ ref }) => ref),
      text: 'These are the dishes guests order most. The kitchen makes each one fresh.',
    };
  }
  return {
    topic: 'general',
    needs: [],
    dishes: named.map(({ ref }) => ref),
    text: named[0] === undefined ? '' : `The ${named[0].item.name} is on the menu today.`,
  };
}

/** Questions of each conversation, oldest first. */
const conversations = new Map<string, string[]>();

export async function answerMenuChat(
  request: IncomingMessage,
  response: ServerResponse,
  { keys, menuOf, dinerOf }: ChatMockDeps,
): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? '')?.[1];
  const diner = token === undefined ? null : dinerOf(token);
  let view: MenuView | null = null;

  const answer = await handleMenuChat(
    new Request('http://127.0.0.1/functions/v1/menu-chat', {
      method: request.method,
      headers: {
        apikey: String(request.headers.apikey),
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: Buffer.concat(chunks).toString('utf8'),
    }),
    {
      keys,
      now: () => new Date(),
      logError: (what, error) => {
        console.error(what, error);
      },
      backend: {
        userId: () => Promise.resolve(diner?.id ?? null),
        menu: (slug) => {
          const menu = menuOf(slug);
          view = menu === null ? null : buildMenuView(menu);
          return Promise.resolve(menu);
        },
        begin: ({ sessionId, question }) => {
          const known = sessionId === null ? undefined : conversations.get(sessionId);
          if (known !== undefined && known.length >= CHAT_MAX_MESSAGES_PER_SESSION) {
            return Promise.resolve({ ok: false, error: 'session_full' });
          }
          const id = known === undefined || sessionId === null ? randomUUID() : sessionId;
          const earlier = known ?? [];
          conversations.set(id, [...earlier, question]);
          return Promise.resolve({
            ok: true,
            session_id: id,
            question_id: randomUUID(),
            question,
            questions_left: question.includes('last question')
              ? 0
              : CHAT_MAX_MESSAGES_PER_SESSION - earlier.length - 1,
            dietary_prefs: diner?.preferences ?? [],
            earlier_questions: earlier,
            history: [],
          });
        },
        finish: () => Promise.resolve(),
      },
      askClaude: async (prompt, onJson) => {
        await wait(THINKING_MS);
        const question = prompt.turns.findLast(({ role }) => role === 'user')?.text ?? '';
        if (view === null || question.includes('break')) throw new Error('No answer (stand-in).');
        const json = JSON.stringify(readAs(question, view));
        for (let end = 12; end < json.length; end += 12) {
          onJson(json.slice(0, end));
          await wait(PIECE_MS);
        }
        return {
          json,
          ended: 'end',
          model: 'stand-in',
          usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
        };
      },
    },
  );

  response.writeHead(answer.status, Object.fromEntries(answer.headers));
  if (answer.body !== null) {
    for await (const chunk of answer.body) response.write(chunk);
  }
  response.end();
}
