/** What the chat asks of Claude, apart from the SDK (claude.ts), so tests can play it. */

import type { Prompt } from './prompt.ts';

export interface Usage {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

export interface Reply {
  json: string;
  /** end: it finished. refusal: Claude declined. cut: it ran out of room. */
  ended: 'end' | 'refusal' | 'cut';
  model: string;
  usage: Usage;
}

/** Asks Claude, telling `onJson` the whole answer so far each time it grows. */
export type AskClaude = (
  prompt: Prompt,
  onJson: (soFar: string) => void,
  signal: AbortSignal,
) => Promise<Reply>;
