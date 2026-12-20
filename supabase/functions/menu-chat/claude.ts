import Anthropic from 'npm:@anthropic-ai/sdk@1.22.0';

import type { AskClaude } from './ask.ts';
import { ANSWER_SCHEMA } from './prompt.ts';

/** Chosen in the build plan (9.3). */
export const CHAT_MODEL = 'claude-haiku-5-5';
/** Thinking counts too. An answer itself is under 200. */
const MAX_TOKENS = 4000;
const TIMEOUT_MS = 20_000;

export function claudeWith(apiKey: string): AskClaude {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS });
  return async (prompt, onJson, signal) => {
    const stream = client.messages.stream({
      model: CHAT_MODEL,
      max_tokens: MAX_TOKENS,
      system: [{ type: 'text', text: prompt.system, cache_control: { type: 'ephemeral' } }],
      messages: prompt.turns.map(({ role, text }) => ({ role, content: text })),
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
    }, { signal });
    let json = '';
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        json += event.delta.text;
        onJson(json);
      }
    }
    const message = await stream.finalMessage();
    return {
      json,
      ended: message.stop_reason === 'end_turn'
        ? 'end'
        : message.stop_reason === 'refusal'
        ? 'refusal'
        : 'cut',
      model: message.model,
      usage: {
        input: message.usage.input_tokens,
        cacheRead: message.usage.cache_read_input_tokens ?? 0,
        cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
        output: message.usage.output_tokens,
      },
    };
  };
}
