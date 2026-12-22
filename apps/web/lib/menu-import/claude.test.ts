// @vitest-environment node
import { APIConnectionError, APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ANSWER_SCHEMA } from './answer';
import { claudeWith, costOf, isBusy } from './claude';
import type { FileBlock } from './files';
import { RULES } from './prompt';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Claude's answer as the API streams it, in two pieces. `begun` is a text block before it. */
function stream(text: string, stopReason = 'end_turn', begun?: string): Response {
  const blocks = [...(begun === undefined ? [] : [begun]), text];
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: 'claude-test',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 2000,
          cache_read_input_tokens: 300,
          output_tokens: 1,
        },
      },
    },
    ...blocks.flatMap((block, index) => [
      { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
      ...[block.slice(0, 5), block.slice(5)].map((piece) => ({
        type: 'content_block_delta',
        index,
        delta: { type: 'text_delta', text: piece },
      })),
      { type: 'content_block_stop', index },
    ]),
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 40 },
    },
    { type: 'message_stop' },
  ];
  return new Response(
    events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}

function claude(respond: () => Response) {
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(respond()));
  vi.stubGlobal('fetch', fetch);
  const ask = claudeWith('sk-ant-test');
  const sent = () => {
    const init = fetch.mock.calls[0]?.[1];
    return {
      headers: new Headers(init?.headers),
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<
        string,
        unknown
      >,
    };
  };
  return { ask, sent, fetch };
}

const files: FileBlock[] = [
  { kind: 'pdf', name: 'dinner.pdf', base64: 'UERG' },
  { kind: 'text', name: 'wine.csv', text: 'Rosso\t9' },
];
const photos: FileBlock[] = [
  { kind: 'photo', name: 'front.jpg', base64: 'QQ==' },
  { kind: 'photo', name: 'back.jpg', base64: 'Qg==' },
];
const never = new AbortController().signal;

describe('asking Claude', () => {
  it('sends the rules, the files and the question, and reads the whole answer', async () => {
    const { ask, sent } = claude(() => stream('{"is_menu":true}'));
    expect(await ask(files, 'What is it?', never)).toEqual({
      json: '{"is_menu":true}',
      ended: 'end',
      model: 'claude-test',
      usage: { input: 10, cacheRead: 300, cacheWrite: 2000, output: 40 },
    });
    const { body, headers } = sent();
    expect(body).toMatchObject({
      stream: true,
      system: RULES,
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
    });
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback');
    expect(body.messages).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'document',
            title: 'dinner.pdf',
            source: { type: 'base64', media_type: 'application/pdf', data: 'UERG' },
          },
          {
            type: 'document',
            title: 'wine.csv',
            source: { type: 'text', media_type: 'text/plain', data: 'Rosso\t9' },
            cache_control: { type: 'ephemeral' },
          },
          { type: 'text', text: 'What is it?' },
        ],
      },
    ]);
  });

  it('numbers the photos, and keeps them for the next question', async () => {
    const { ask, sent } = claude(() => stream('{}'));
    await ask(photos, 'What is it?', never);
    expect(sent().body.messages).toMatchObject([
      {
        content: [
          { type: 'text', text: 'Photo 1: front.jpg' },
          { type: 'image', source: { media_type: 'image/jpeg', data: 'QQ==' } },
          { type: 'text', text: 'Photo 2: back.jpg' },
          { type: 'image', cache_control: { type: 'ephemeral' } },
          { type: 'text', text: 'What is it?' },
        ],
      },
    ]);
  });

  it.each([
    ['max_tokens', 'cut'],
    ['refusal', 'refusal'],
    ['pause_turn', 'cut'],
    ['schema_enforcement_failed', 'mismatch'],
  ])('that stops with %s is %s', async (reason, ended) => {
    const { ask } = claude(() => stream('{}', reason));
    expect((await ask(files, 'What is it?', never)).ended).toBe(ended);
  });

  it('reads the whole answer when another model took over halfway', async () => {
    const { ask } = claude(() => stream('{"is_menu":true}', 'end_turn', '{"is_me'));
    expect((await ask(files, 'What is it?', never)).json).toBe('{"is_menu":true}');
  });

  it('stops when it is told to', async () => {
    const { ask } = claude(() => stream('{}'));
    const stop = new AbortController();
    stop.abort();
    await expect(ask(files, 'What is it?', stop.signal)).rejects.toThrow(APIUserAbortError);
  });

  it('that is refused for good is not asked twice', async () => {
    const { ask, fetch } = claude(() =>
      Response.json(
        { type: 'error', error: { type: 'invalid_request_error', message: 'No' } },
        { status: 400 },
      ),
    );
    const error: unknown = await ask(files, 'What is it?', never).catch((e: unknown) => e);
    expect(fetch).toHaveBeenCalledOnce();
    expect(isBusy(error)).toBe(false);
  });
});

describe('a failure', () => {
  const status = (code: number) => APIError.generate(code, {}, 'No', new Headers());

  it('can pass when Claude is busy or the line broke', () => {
    expect([408, 429, 500, 503, 529].map((code) => isBusy(status(code)))).not.toContain(false);
    expect(isBusy(new APIConnectionError({ message: 'No line' }))).toBe(true);
  });

  it('stays when the request, the key or the code is wrong', () => {
    expect([400, 401, 403, 404, 413].map((code) => isBusy(status(code)))).not.toContain(true);
    expect(isBusy(new APIUserAbortError())).toBe(false);
    expect(isBusy(new Error('Other'))).toBe(false);
  });
});

describe('what it costs', () => {
  it('adds up what goes in, the cache and what comes out', () => {
    const million = 1_000_000;
    expect(costOf({ input: million, cacheRead: 0, cacheWrite: 0, output: 0 })).toBe(4);
    expect(
      costOf({ input: 0, cacheRead: million, cacheWrite: million, output: million }),
    ).toBeCloseTo(25.2);
  });
});
