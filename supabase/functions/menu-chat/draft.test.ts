import { assertEquals } from 'jsr:@std/assert@1';
import { finishedSentences, readDraft } from './draft.ts';

const whole = JSON.stringify({
  topic: 'general',
  needs: ['gluten_free'],
  dishes: ['d1', 'd2]'],
  text: 'The "Caesar" is good.\nSo is the crème brûlée \\ €5.',
});

Deno.test('reads a whole answer', () => {
  assertEquals(readDraft(whole), JSON.parse(whole));
});

Deno.test('reads every unfinished answer without failing or running ahead', () => {
  const text = (JSON.parse(whole) as { text: string }).text;
  let longest = 0;
  for (let length = 0; length <= whole.length; length++) {
    const draft = readDraft(whole.slice(0, length));
    if (draft === null) throw new Error(`Not read at ${length}`);
    assertEquals(text.startsWith(draft.text), true, `at ${length}: ${draft.text}`);
    assertEquals(draft.text.length >= longest, true, `shorter at ${length}`);
    longest = draft.text.length;
    // The fields before the text are never half read.
    if (draft.dishes !== undefined) assertEquals(draft.dishes, ['d1', 'd2]']);
    if (draft.text !== '') assertEquals([draft.topic, draft.needs?.length], ['general', 1]);
  }
  assertEquals(longest, text.length);
});

Deno.test('reads escapes that are only half there', () => {
  const start = '{"topic":"general","needs":[],"dishes":[],"text":"Cr';
  for (const end of ['\\', '\\u', '\\u00', '\\u00e']) assertEquals(readDraft(start + end)?.text, 'Cr');
  assertEquals(readDraft(`${start}\\u00e8`)?.text, 'Crè');
  assertEquals(readDraft(`${start}\\\\`)?.text, 'Cr\\');
});

Deno.test('refuses anything that is not such an object', () => {
  for (const json of ['Hello', '[1]', '{"topic": 4}', '{"text": {"a": 1}}']) {
    assertEquals(readDraft(json), null);
  }
});

Deno.test('waits for whole sentences', () => {
  assertEquals(finishedSentences('The Caesar is $14.'), '');
  assertEquals(finishedSentences('The Caesar is $14.00. It is'), 'The Caesar is $14.00.');
  assertEquals(finishedSentences('One. Two! Three'), 'One. Two!');
});
