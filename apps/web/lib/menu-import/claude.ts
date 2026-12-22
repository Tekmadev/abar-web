import 'server-only';

import Anthropic, { APIError, APIUserAbortError } from '@anthropic-ai/sdk';

import { ANSWER_SCHEMA } from './answer';
import type { FileBlock } from './files';
import { RULES } from './prompt';

/** Asks Claude one question about the files of a menu (docs/AI.md, "Menu import"). */

/**
 * The newest top model, so that the fewest dishes need a look. Moving to a newer one is this line,
 * its prices below, and a run of the sample menus (docs/AI.md, "Checking the menu import").
 */
export const IMPORT_MODEL = 'claude-opus-5-6';
/** US dollars per million tokens (platform.claude.com/docs, Pricing). */
export const PRICES = { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 } as const;

/** Thinking counts too. Thirty dishes are about 5,000. */
const MAX_TOKENS = 48_000;
const FALLBACKS = 'server-side-fallback-2026-07-01';

export interface Usage {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

export interface Answered {
  json: string;
  /**
   * 'cut' when it ran out of room, 'refusal' when Claude would not answer, 'mismatch' when the
   * answer never took the shape asked for.
   */
  ended: 'end' | 'cut' | 'refusal' | 'mismatch';
  model: string;
  usage: Usage;
}

export type Ask = (
  files: readonly FileBlock[],
  question: string,
  signal: AbortSignal,
) => Promise<Answered>;

export const costOf = (usage: Usage): number =>
  (usage.input * PRICES.input +
    usage.cacheRead * PRICES.cacheRead +
    usage.cacheWrite * PRICES.cacheWrite +
    usage.output * PRICES.output) /
  1_000_000;

/** Whether asking again later can help: Claude is busy, or the line to it broke. */
export function isBusy(error: unknown): boolean {
  if (!(error instanceof APIError) || error instanceof APIUserAbortError) return false;
  // No status: the connection failed or took too long.
  const status: unknown = error.status;
  return typeof status !== 'number' || status === 408 || status === 429 || status >= 500;
}

function blockOf(file: FileBlock, page: number): Anthropic.Beta.BetaContentBlockParam[] {
  switch (file.kind) {
    case 'pdf':
      return [
        {
          type: 'document',
          title: file.name,
          source: { type: 'base64', media_type: 'application/pdf', data: file.base64 },
        },
      ];
    case 'photo':
      return [
        { type: 'text', text: `Photo ${String(page)}: ${file.name}` },
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: file.base64 },
        },
      ];
    case 'text':
      return [
        {
          type: 'document',
          title: file.name,
          source: { type: 'text', media_type: 'text/plain', data: file.text },
        },
      ];
  }
}

function endedBy(reason: string | null): Answered['ended'] {
  switch (reason) {
    case 'end_turn':
      return 'end';
    case 'refusal':
      return 'refusal';
    // Newer than the SDK's own list of reasons.
    case 'schema_enforcement_failed':
      return 'mismatch';
    default:
      return 'cut';
  }
}

export function claudeWith(apiKey: string): Ask {
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  return async (files, question, signal) => {
    const shown = files.flatMap((file, index) => blockOf(file, index + 1));
    const last = shown.at(-1);
    // The rules and the files are the same for every question about them.
    if (last !== undefined && (last.type === 'document' || last.type === 'image')) {
      last.cache_control = { type: 'ephemeral' };
    }
    const message = await client.beta.messages
      .stream(
        {
          model: IMPORT_MODEL,
          max_tokens: MAX_TOKENS,
          betas: [FALLBACKS],
          fallbacks: 'default',
          system: RULES,
          messages: [{ role: 'user', content: [...shown, { type: 'text', text: question }] }],
          output_config: { effort: 'high', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
        },
        { signal },
      )
      .finalMessage();
    return {
      // The last one: when another model takes over halfway, what the first began comes before it.
      json: message.content.filter((block) => block.type === 'text').at(-1)?.text ?? '',
      ended: endedBy(message.stop_reason),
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
