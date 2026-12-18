/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  costOf,
  MAX_AVERAGE_COST as EVAL_LIMIT,
  PRICES,
} from '../../../../supabase/functions/menu-chat/cost';
import { costProblem, MAX_AVERAGE_COST, pricesOf, runChatUpkeep } from './upkeep';

const usage = {
  model: 'claude-haiku-5-5',
  answers: 100,
  stopped: 2,
  input_tokens: 60_000,
  cache_read_tokens: 500_000,
  cache_write_tokens: 100_000,
  output_tokens: 20_000,
};

const fetchMock = vi.fn<typeof fetch>();
const reportError = vi.fn((_error: unknown) => Promise.resolve());

function run(chatOn = true) {
  return runChatUpkeep({
    supabaseUrl: 'https://example.supabase.co/',
    secretKey: 'sb_secret_for_tests',
    chatOn,
    reportError,
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  reportError.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what a question costs', () => {
  it('is fine while the average stays under the limit, and on a day without questions', () => {
    expect(costProblem([usage])).toBeNull();
    expect(costProblem([])).toBeNull();
  });

  it('is reported when the average is over it', () => {
    expect(costProblem([{ ...usage, answers: 10, cache_write_tokens: 400_000 }])).toMatch(
      /cost \$0\.0071 per answer .*\(10 answers\)$/,
    );
  });

  it('is reported when nobody wrote down the price of a model', () => {
    expect(costProblem([usage, { ...usage, model: 'another-model' }])).toContain('another-model');
    expect(pricesOf('claude-haiku-5-5-20990101')).toEqual(pricesOf('claude-haiku-5-5'));
  });

  it('is worked out as the evals do', () => {
    expect(pricesOf('claude-haiku-5-5')).toEqual(PRICES);
    expect(MAX_AVERAGE_COST).toBe(EVAL_LIMIT);
    expect(
      costOf({ input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 1_000_000 }),
    ).toBeCloseTo(0.6);
  });
});

describe('runChatUpkeep', () => {
  it('runs the database function with the secret key, and stays quiet when all is well', async () => {
    fetchMock.mockResolvedValue(Response.json({ conversations_deleted: 3, usage: [usage] }));
    await run();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://example.supabase.co/rest/v1/rpc/menu_chat_upkeep');
    expect(new Headers(init?.headers).get('apikey')).toBe('sb_secret_for_tests');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('does not mind that the function is not there while the chat is off', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ code: 'PGRST202' }, { status: 404 })),
    );
    await run(false);
    expect(reportError).not.toHaveBeenCalled();
    await run(true);
    expect(reportError).toHaveBeenCalledOnce();
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('failed'))],
    ['fails', () => Promise.resolve(new Response('', { status: 500 }))],
    ['answers with something else', () => Promise.resolve(Response.json({ usage: [{}] }))],
    [
      'says that questions cost too much',
      () => Promise.resolve(Response.json({ usage: [{ ...usage, answers: 1 }] })),
    ],
  ])('reports a database that %s, and never throws', async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    await expect(run()).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledOnce();
  });
});
