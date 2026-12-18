import 'server-only';

/**
 * The menu chat's daily upkeep, run by the keep-alive cron job (app/api/cron/keep-alive):
 * `menu_chat_upkeep()` deletes conversations after 90 days and adds up the last day's tokens, and
 * this reports to Sentry when a question costs more than the build plan allows (9.3).
 */

/** US dollars per million tokens, by the name the API gives the model (docs/AI.md). */
const PRICES: Readonly<Record<string, Prices>> = {
  'claude-haiku-5-5': { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
};

/** What a question may cost on average. */
export const MAX_AVERAGE_COST = 0.002;

const TIMEOUT_MS = 10_000;

interface Prices {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number;
}

/** Its message never carries what anyone asked. */
export class MenuChatUpkeepError extends Error {
  override name = 'MenuChatUpkeepError';
}

interface ModelUsage {
  model: string;
  answers: number;
  input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  output_tokens: number;
}

const COUNTS = [
  'answers',
  'input_tokens',
  'cache_read_tokens',
  'cache_write_tokens',
  'output_tokens',
] as const;

function isModelUsage(value: unknown): value is ModelUsage {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.model === 'string' && COUNTS.every((name) => typeof row[name] === 'number');
}

export function pricesOf(model: string): Prices | undefined {
  // The API may add a release date to the name.
  return Object.entries(PRICES).find(
    ([name]) => model === name || model.startsWith(`${name}-`),
  )?.[1];
}

/** What is wrong with a day's cost, or null when nothing is. */
export function costProblem(usage: readonly ModelUsage[]): string | null {
  let answers = 0;
  let cost = 0;
  for (const row of usage) {
    const prices = pricesOf(row.model);
    if (prices === undefined) {
      return `The menu chat's cost is unknown: no price for ${row.model} in lib/chat/upkeep.ts`;
    }
    answers += row.answers;
    cost +=
      (row.input_tokens * prices.input +
        row.cache_read_tokens * prices.cacheRead +
        row.cache_write_tokens * prices.cacheWrite +
        row.output_tokens * prices.output) /
      1_000_000;
  }
  if (answers === 0 || cost / answers <= MAX_AVERAGE_COST) return null;
  return `The menu chat cost $${(cost / answers).toFixed(4)} per answer over the last day, more than $${String(MAX_AVERAGE_COST)} (${String(answers)} answers)`;
}

export interface ChatUpkeepDeps {
  supabaseUrl: string;
  secretKey: string;
  /** ABAR_MENU_CHAT: while the chat is off, the database may not have the function yet. */
  chatOn: boolean;
  reportError: (error: unknown) => Promise<void>;
}

/** Never throws: what goes wrong is reported. */
export async function runChatUpkeep({
  supabaseUrl,
  secretKey,
  chatOn,
  reportError,
}: ChatUpkeepDeps): Promise<void> {
  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/menu_chat_upkeep`,
      {
        method: 'POST',
        headers: { apikey: secretKey, 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (response.status === 404 && !chatOn) return;
    if (!response.ok) {
      throw new MenuChatUpkeepError(`menu_chat_upkeep answered ${String(response.status)}`);
    }
    const body: unknown = await response.json();
    const usage =
      typeof body === 'object' && body !== null && 'usage' in body ? body.usage : undefined;
    if (!Array.isArray(usage) || !usage.every(isModelUsage)) {
      throw new MenuChatUpkeepError('menu_chat_upkeep answered with an unexpected result');
    }
    const problem = costProblem(usage);
    if (problem !== null) throw new MenuChatUpkeepError(problem);
  } catch (error) {
    await reportError(error);
  }
}
