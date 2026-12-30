import { describe, expect, it } from 'vitest';

import {
  type ChatAnswer,
  chatAnswerText,
  chatClosingText,
  chatDishGroups,
  type ChatErrorCode,
  chatErrorCode,
  chatErrorText,
  chatEventReader,
  chatNeedLabel,
  readChatEvent,
} from './chat';
import { t, tPlural } from './copy';

const answer = (fields: Partial<ChatAnswer> = {}): ChatAnswer => ({
  outcome: 'answered',
  needs: [],
  dishes: [],
  more: 0,
  text: null,
  confirm: false,
  wholeMenuHalal: false,
  halalCertifiedBy: null,
  ...fields,
});

describe('readChatEvent', () => {
  it('reads each kind of event', () => {
    expect(
      readChatEvent(
        '{"type":"start","session_id":"s1","questions_left":19,"preferences":["gluten_free","new_tag"]}',
      ),
    ).toEqual({ type: 'start', sessionId: 's1', questionsLeft: 19, preferences: ['gluten_free'] });
    expect(readChatEvent('{"type":"text","text":"Hello."}')).toEqual({
      type: 'text',
      text: 'Hello.',
    });
    expect(
      readChatEvent(
        JSON.stringify({
          type: 'answer',
          outcome: 'answered',
          topic: 'dietary',
          needs: ['peanut'],
          dishes: [{ id: 'a', verdict: 'conflicts' }],
          more: 2,
          text: null,
          confirm: true,
        }),
      ),
    ).toEqual({
      type: 'answer',
      answer: answer({
        needs: ['peanut'],
        dishes: [{ id: 'a', verdict: 'conflicts' }],
        more: 2,
        confirm: true,
      }),
    });
    expect(readChatEvent('{"type":"error","code":"anything"}')).toEqual({
      type: 'error',
      code: 'unavailable',
    });
  });

  it('never reads an unknown verdict as a fit, or drops the disclaimer by itself', () => {
    const event = readChatEvent(
      '{"type":"answer","outcome":"answered","dishes":[{"id":"a","verdict":"maybe"},{"id":"b"},{"verdict":"fits"}]}',
    );
    expect(event).toEqual({
      type: 'answer',
      answer: answer({
        dishes: [
          { id: 'a', verdict: 'ask' },
          { id: 'b', verdict: 'ask' },
        ],
        confirm: true,
      }),
    });
  });

  it('reads that a whole menu is halal, and takes nothing else for it', () => {
    const read = (fields: Record<string, unknown>) =>
      readChatEvent(JSON.stringify({ type: 'answer', outcome: 'answered', ...fields }));
    const reads = (fields: Partial<ChatAnswer>) => ({
      type: 'answer',
      answer: answer({ confirm: true, ...fields }),
    });
    expect(read({ whole_menu_halal: true, halal_certified_by: 'Example Halal Board' })).toEqual(
      reads({ wholeMenuHalal: true, halalCertifiedBy: 'Example Halal Board' }),
    );
    expect(read({ whole_menu_halal: true, halal_certified_by: '' })).toEqual(
      reads({ wholeMenuHalal: true }),
    );
    for (const none of [undefined, null, false, 'yes', 1])
      expect(read({ whole_menu_halal: none })).toEqual(reads({}));
  });

  it('leaves out what it does not know', () => {
    for (const json of ['', 'hello', 'null', '4', '{}', '{"type":"later"}', '{"type":"text"}']) {
      expect(readChatEvent(json)).toBeNull();
    }
  });
});

describe('chatEventReader', () => {
  const stream =
    'data: {"type":"text","text":"Crème."}\n\n: keep-alive\n\ndata: {"type":"text","text":"Two."}\r\n\r\n';

  it('reads events from pieces cut anywhere', () => {
    for (let cut = 0; cut <= stream.length; cut++) {
      const read = chatEventReader();
      const events = [...read(stream.slice(0, cut)), ...read(stream.slice(cut))];
      expect(events, `cut at ${String(cut)}`).toEqual([
        { type: 'text', text: 'Crème.' },
        { type: 'text', text: 'Two.' },
      ]);
    }
  });
});

it('reads why a question was refused', () => {
  expect(chatErrorCode({ error: 'daily_limit' })).toBe('daily_limit');
  for (const body of [null, 'no', {}, { error: 'new' }])
    expect(chatErrorCode(body)).toBe('unavailable');
});

it('names needs as a guest would', () => {
  expect(['gluten_free', 'peanut', 'tree_nut'].map((code) => chatNeedLabel(code as never))).toEqual(
    ['Gluten-free', 'No peanuts', 'No tree nuts'],
  );
});

describe('what an answer says', () => {
  it('groups dishes by verdict, each under its own line', () => {
    const groups = chatDishGroups(
      answer({
        dishes: [
          { id: 'a', verdict: 'ask' },
          { id: 'b', verdict: 'fits' },
          { id: 'c', verdict: 'conflicts' },
          { id: 'd', verdict: 'fits' },
        ],
      }),
    );
    expect(groups.map(({ title, dishes }) => [title, dishes.map(({ id }) => id)])).toEqual([
      [t('chat.verdicts.fits'), ['b', 'd']],
      [t('chat.verdicts.conflicts'), ['c']],
      [t('chat.verdicts.ask'), ['a']],
    ]);
  });

  it("introduces plain dishes only when the assistant's words do not", () => {
    const dishes = [{ id: 'a', verdict: null }];
    expect(chatDishGroups(answer({ dishes }))[0]?.title).toBe(t('chat.dishes'));
    expect(chatDishGroups(answer({ dishes, text: 'Try this.' }))[0]?.title).toBeNull();
  });

  it('always says something', () => {
    expect(chatAnswerText(answer({ text: 'Try this.' }))).toBe('Try this.');
    expect(chatAnswerText(answer())).toBe(t('chat.askServer'));
    expect(chatAnswerText(answer({ dishes: [{ id: 'a', verdict: 'fits' }] }))).toBeNull();
    expect(chatAnswerText(answer({ outcome: 'ask_server', text: 'It is safe.' }))).toBe(
      t('chat.askServer'),
    );
    expect(chatAnswerText(answer({ outcome: 'off_topic' }))).toBe(t('chat.offTopic'));
    expect(chatAnswerText(answer({ outcome: 'refused' }))).toBe(t('chat.refused'));
  });

  it('says that a whole menu is halal as the word of the restaurant', () => {
    const said = 'The restaurant says its whole menu is halal.';
    const dishes = [{ id: 'a', verdict: 'fits' }] as const;
    const halal = (fields: Partial<ChatAnswer>) =>
      chatAnswerText(answer({ wholeMenuHalal: true, dishes, ...fields }));
    expect(halal({})).toBe(said);
    expect(halal({ halalCertifiedBy: 'Example Halal Board' })).toBe(
      `${said} Certified by Example Halal Board.`,
    );
    expect(halal({ halalCertifiedBy: 'Example Foods Inc.' })).toBe(
      `${said} Certified by Example Foods Inc.`,
    );
    expect(halal({ outcome: 'ask_server' })).toBe(
      `${said} For anything else, please ask your server.`,
    );
    expect(halal({ outcome: 'off_topic' })).toBe(t('chat.offTopic'));
    expect(chatAnswerText(answer({ halalCertifiedBy: 'Example Halal Board', dishes }))).toBeNull();
  });

  it('says how many more dishes fit, or who knows about the rest', () => {
    const conflict = { id: 'a', verdict: 'conflicts' } as const;
    const fit = { id: 'b', verdict: 'fits' } as const;
    expect(chatClosingText(answer({ dishes: [fit], more: 3 }))).toBe(tPlural('chat.more', 3));
    expect(chatClosingText(answer({ dishes: [conflict] }))).toBe(t('chat.otherDishes'));
    expect(chatClosingText(answer({ dishes: [conflict, fit] }))).toBeNull();
    expect(chatClosingText(answer({ text: 'Try this.' }))).toBeNull();
  });

  it('puts every reason for no answer into words', () => {
    const codes: ChatErrorCode[] = [
      'unavailable',
      'daily_limit',
      'too_many_questions',
      'session_full',
      'signed_out',
    ];
    for (const code of codes) expect(chatErrorText(code)).not.toBe('');
  });
});
