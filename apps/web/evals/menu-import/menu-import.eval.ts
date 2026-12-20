/**
 * Has Claude read the sample menus and says whether the import may be used (grade.ts). It costs real
 * money: it needs ANTHROPIC_API_KEY, and starts no further menu once MAX_COST (US dollars, 3 unless
 * given) is spent. ONLY=<part of an id> reads fewer. REPORT=<file> also writes the result as
 * Markdown, for docs/evals.
 *
 * Run from GitHub: Actions, "Menu import evals" (docs/AI.md, "Checking the menu import").
 */

import { writeFile } from 'node:fs/promises';

import { expect, it } from 'vitest';

import { type Ask, claudeWith, costOf, IMPORT_MODEL } from '@/lib/menu-import/claude';

import { type Grade, grade, verdict } from './grade';
import { SAMPLES } from './menus';
import { readSample, type SampleRead } from './read-sample';

const { ANTHROPIC_API_KEY, MAX_COST, ONLY = '', REPORT = '' } = process.env;

const percent = (part: number, all: number) =>
  all === 0 ? 'none' : `${String(part)} of ${String(all)} (${(100 * (part / all)).toFixed(1)}%)`;

function problemsOf(graded: Grade, read: SampleRead): string[] {
  return [
    ...(read.error === null ? [] : [`It ended as ${read.error}`]),
    ...read.failures.map((failure) => `On the way: ${failure}`),
    ...graded.unsafe.map((what) => `UNSAFE: ${what}`),
    ...graded.wrongPrice.map(
      ({ name, marked }) => `Wrong price: ${name}${marked ? ' (marked)' : ', and not marked'}`,
    ),
    ...graded.missing.map((name) => `Missing: ${name}`),
    ...graded.invented.map((name) => `Not on the menu: ${name}`),
    ...(read.result?.notes ?? []).map((note) => `Note for the owner: ${note}`),
  ];
}

it('reads the sample menus well enough for an owner', async () => {
  if (ANTHROPIC_API_KEY === undefined || ANTHROPIC_API_KEY === '') {
    throw new Error('ANTHROPIC_API_KEY is not set. See docs/AI.md, "Checking the menu import".');
  }
  const maxCost = Number(MAX_COST ?? '3');
  if (!(maxCost > 0 && maxCost <= 20)) throw new Error('MAX_COST is more than 0 and at most 20.');

  const claude = claudeWith(ANTHROPIC_API_KEY);
  let spent = 0;
  const ask: Ask = async (...question) => {
    const answer = await claude(...question);
    spent += costOf(answer.usage);
    return answer;
  };

  const samples = SAMPLES.filter(({ id }) => id.includes(ONLY));
  const results: { id: string; read: SampleRead; graded: Grade; cost: number }[] = [];
  // One after another, so that the limit can stop the next one.
  for (const sample of samples) {
    if (spent >= maxCost) break;
    const before = spent;
    const read = await readSample(sample, ask);
    results.push({ id: sample.id, read, graded: grade(sample, read.result), cost: spent - before });
  }

  const reasons = [
    ...(results.length < samples.length ? ['it stopped at the cost limit'] : []),
    ...verdict(results.map(({ graded }) => graded)),
  ];
  const passed = ONLY === '' ? 'May be used.' : 'These passed. Using it needs every sample.';
  const report = [
    '# Menu import evals',
    '',
    `${new Date().toISOString().slice(0, 10)}, \`${IMPORT_MODEL}\`${ONLY === '' ? '' : `, only \`${ONLY}\``}.`,
    `**${reasons.length > 0 ? `Must not be used yet: ${reasons.join('; ')}.` : passed}**`,
    '',
    '| Menu | Right name and price | Right section | Options | Marked though right | Time | Cost |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...results.map(({ id, read, graded, cost }) => {
      const cells = [
        id,
        percent(graded.right, graded.dishes),
        percent(graded.inSection, graded.dishes),
        percent(graded.choices.right, graded.choices.expected),
        String(graded.marked),
        `${String(Math.round(read.cost.durationMs / 1000))} s`,
        `$${cost.toFixed(2)}`,
      ];
      return `| ${cells.join(' | ')} |`;
    }),
    '',
    `Total cost: $${spent.toFixed(2)}.`,
    ...results.flatMap(({ id, read, graded }) => {
      const problems = problemsOf(graded, read);
      return problems.length === 0
        ? []
        : ['', `## ${id}`, '', ...problems.map((one) => `- ${one}`)];
    }),
    '',
  ].join('\n');
  process.stdout.write(`\n${report}`);
  if (REPORT !== '') await writeFile(REPORT, report);
  expect(reasons).toEqual([]);
});
