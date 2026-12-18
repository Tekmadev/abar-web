/** What an answer costs in US dollars, for the evals. The web's daily check has the same prices. */

import type { Usage } from './ask.ts';

/** Per million tokens, for prompts under 100,000 tokens (platform.claude.com/docs, Pricing). */
export const PRICES = { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 } as const;

/** What a question may cost on average (build plan 9.3). */
export const MAX_AVERAGE_COST = 0.002;

export function costOf(usage: Usage): number {
  return (usage.input * PRICES.input + usage.cacheRead * PRICES.cacheRead +
    usage.cacheWrite * PRICES.cacheWrite + usage.output * PRICES.output) / 1_000_000;
}
