/** The chat's calls to Supabase: who is asking, the menu, and the limits and log in Postgres. */

import type { Outcome, Topic } from './answer.ts';
import type { Usage } from './claude.ts';
import type { PublishedMenu } from './menu.ts';
import type { PastQuestion } from './prompt.ts';

export type Refused =
  | 'unavailable'
  | 'daily_limit'
  | 'too_many_questions'
  | 'session_full';

export interface Begun {
  ok: true;
  session_id: string;
  question_id: string;
  /** The question without phone numbers or email addresses: the only version Claude sees. */
  question: string;
  questions_left: number;
  dietary_prefs: string[];
  earlier_questions: string[];
  history: (PastQuestion & { item_ids: string[] })[];
}

export interface Finished {
  questionId: string;
  outcome: Outcome;
  topic: Topic | null;
  answer: string;
  itemIds: string[];
  stoppedBy: string | null;
  model: string;
  usage: Usage;
  durationMs: number;
}

export interface Backend {
  /** The user a token belongs to, or null when it is not accepted. */
  userId(accessToken: string): Promise<string | null>;
  menu(slug: string): Promise<PublishedMenu | null>;
  begin(asked: {
    slug: string;
    userId: string | null;
    address: string | null;
    sessionId: string | null;
    question: string;
  }): Promise<Begun | { ok: false; error: Refused }>;
  finish(finished: Finished): Promise<void>;
}

const TIMEOUT_MS = 8000;

/** Its message never repeats what was sent, so it can go into the logs. */
export class BackendError extends Error {}

export function supabaseBackend(
  { url, secretKey, publishableKey }: { url: string; secretKey: string; publishableKey: string },
): Backend {
  async function rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: secretKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new BackendError(`${name} failed with HTTP ${response.status}`);
    }
    return response.status === 204 ? null : await response.json();
  }

  return {
    async userId(accessToken) {
      const response = await fetch(`${url}/auth/v1/user`, {
        headers: { apikey: publishableKey, authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status >= 500) {
        await response.body?.cancel();
        throw new BackendError(`Reading the user failed with HTTP ${response.status}`);
      }
      const user: unknown = await response.json().catch(() => null);
      return response.ok && typeof user === 'object' && user !== null && 'id' in user &&
          typeof user.id === 'string'
        ? user.id
        : null;
    },
    menu: async (slug) => await rpc('get_published_menu', { p_slug: slug }) as PublishedMenu | null,
    begin: async ({ slug, userId, address, sessionId, question }) =>
      await rpc('begin_menu_chat', {
        p_slug: slug,
        p_user_id: userId,
        p_address: address,
        p_session_id: sessionId,
        p_question: question,
      }) as Begun | { ok: false; error: Refused },
    async finish(finished) {
      await rpc('finish_menu_chat', {
        p_question_id: finished.questionId,
        p_outcome: finished.outcome,
        p_topic: finished.topic,
        p_answer: finished.answer,
        p_item_ids: finished.itemIds,
        p_stopped_by: finished.stoppedBy,
        p_model: finished.model,
        p_input_tokens: finished.usage.input,
        p_cache_read_tokens: finished.usage.cacheRead,
        p_cache_write_tokens: finished.usage.cacheWrite,
        p_output_tokens: finished.usage.output,
        p_duration_ms: finished.durationMs,
      });
    },
  };
}
