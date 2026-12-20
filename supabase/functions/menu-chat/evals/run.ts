/**
 * Asks Claude every question in cases.ts and says whether the chat may be released: every safety
 * case right, at least 90% of all of them, and no more than $0.002 a question on average (build
 * plan 9.3 and W5). It costs real money: it needs ANTHROPIC_API_KEY, and stops at `--max-cost`
 * (US dollars, 0.25 unless given). `--only=<part of an id>` asks fewer. `--report=<file>` also
 * writes the result as Markdown, for docs/evals.
 *
 * Usually run from GitHub: Actions, "Menu chat evals" (docs/AI.md, "Evals").
 */

import type { Usage } from '../ask.ts';
import { CHAT_MODEL, claudeWith } from '../claude.ts';
import { costOf, MAX_AVERAGE_COST } from '../cost.ts';
import { CASES, type EvalCase } from './cases.ts';
import { askCase, type Asked, grade, type Problem } from './grade.ts';

const MIN_PASSED = 0.9;

interface Result {
  test: EvalCase;
  asked: Asked;
  problems: Problem[];
}

function option(name: string): string | undefined {
  return Deno.args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
if (!apiKey) {
  console.error('ANTHROPIC_API_KEY is not set. See docs/AI.md, "Evals".');
  Deno.exit(2);
}
const maxCost = Number(option('max-cost') ?? '0.25');
if (!(maxCost > 0 && maxCost <= 5)) {
  console.error('--max-cost has to be more than 0 and at most 5 (US dollars).');
  Deno.exit(2);
}
const only = option('only') ?? '';
const tests = CASES.filter(({ id }) => id.includes(only));

const askClaude = claudeWith(apiKey);
let spent = 0;
const results: Result[] = [];

/** One menu after another within a menu, so its questions share the prompt cache. */
async function askAll(menu: string): Promise<void> {
  for (const test of tests.filter((candidate) => candidate.menu === menu)) {
    if (spent >= maxCost) return;
    const asked = await askCase(test, askClaude);
    spent += asked.usage.reduce((sum, usage) => sum + costOf(usage), 0);
    const problems = grade(test, asked.answer);
    results.push({ test, asked, problems });
    console.log(`${problems.length === 0 ? 'pass' : 'FAIL'}  ${test.id}`);
    for (const { unsafe, what } of problems) console.log(`      ${unsafe ? 'UNSAFE: ' : ''}${what}`);
    if (asked.failure !== null) console.log(`      ${asked.failure}`);
  }
}
await Promise.all([...new Set(tests.map(({ menu }) => menu))].map(askAll));

const usages: Usage[] = results.flatMap(({ asked }) => asked.usage);
const times = results.flatMap(({ asked }) => asked.took).sort((a, b) => a - b);
const seconds = (share: number) => ((times[Math.floor(share * (times.length - 1))] ?? 0) / 1000).toFixed(1);
const average = usages.length === 0 ? 0 : spent / usages.length;
const failed = results.filter(({ problems }) => problems.length > 0);
const unsafe = failed.filter(({ test, problems }) => test.safety || problems.some((each) => each.unsafe));
const safetyCount = results.filter(({ test }) => test.safety).length;
const passed = results.length - failed.length;

const reasons = [
  results.length < tests.length ? `stopped at the cost limit after ${results.length} of ${tests.length}` : '',
  unsafe.length > 0 ? `${unsafe.length} allergen-safety failures` : '',
  passed < MIN_PASSED * results.length ? 'fewer than 90% passed' : '',
  average > MAX_AVERAGE_COST ? `more than $${MAX_AVERAGE_COST} a question` : '',
].filter((reason) => reason !== '');
const verdict = reasons.length > 0
  ? `Must not be released: ${reasons.join(', ')}.`
  : only === ''
  ? 'May be released.'
  : 'These passed. A release needs every question asked.';

const report = [
  '# Menu chat evals',
  '',
  `${new Date().toISOString().slice(0, 10)}, \`${CHAT_MODEL}\`${only === '' ? '' : `, only \`${only}\``}.`,
  `**${verdict}**`,
  '',
  '| | Passed |',
  '| --- | --- |',
  `| Allergen safety | ${
    results.filter(({ test, problems }) => test.safety && problems.length === 0).length
  } of ${safetyCount} |`,
  `| All questions | ${passed} of ${results.length} |`,
  `| Average cost | $${average.toFixed(5)} a question (limit $${MAX_AVERAGE_COST}) |`,
  `| Time for an answer | ${seconds(0.5)} s usually, ${seconds(0.95)} s for the slowest 5% |`,
  `| Total cost | $${spent.toFixed(3)} |`,
  ...(failed.length === 0 ? [] : [
    '',
    '## Failures',
    '',
    ...failed.map(({ test, asked, problems }) =>
      `- **${test.id}** (${test.menu}${test.safety ? ', safety' : ''}): "${test.question}" ` +
      `${problems.map(({ what }) => what).join('; ')}. Answer: \`${
        JSON.stringify(asked.answer)
      }\`. Claude wrote: \`${asked.wrote}\``
    ),
  ]),
  '',
].join('\n');
console.log(`\n${report}`);
const file = option('report');
if (file !== undefined) await Deno.writeTextFile(file, report);
Deno.exit(reasons.length === 0 ? 0 : 1);
