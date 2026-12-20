import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The menu import's evals cost money and get a key, so what may start them is checked here. */
describe('the menu import evals job', () => {
  const evals = read('../.github/workflows/menu-import-evals.yml')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  it('only starts by hand, on main, behind the approved environment', () => {
    assert.match(evals, /^on:\n {2}workflow_dispatch:/m);
    assert.doesNotMatch(evals, /^ {2}(?:push|pull_request|schedule|workflow_run):/m);
    assert.match(evals, /^ {4}environment: abar-dev$/m);
    assert.match(evals, /github\.ref == 'refs\/heads\/main'/);
  });

  it('gives the Claude key to one step, and nothing of Supabase, always with a cost limit', () => {
    assert.deepEqual(
      [...evals.matchAll(/secrets\.([A-Z_]+)/g)].map(([, name]) => name),
      ['ANTHROPIC_API_KEY'],
    );
    assert.match(evals, /MAX_COST: \$\{\{ inputs\.max_cost \}\}/);
    assert.match(evals, /default: '3'/);
  });

  it('never puts an input straight into a command', () => {
    for (const [run] of evals.matchAll(/^ +(?:- )?run: .*$/gm)) assert.doesNotMatch(run, /\$\{\{/);
  });

  it('is the only thing that runs them: the tests of every pull request do not', () => {
    const { scripts } = JSON.parse(read('../apps/web/package.json'));
    assert.match(scripts['evals:menu-import'], /--config evals\/vitest\.config\.ts/);
    assert.match(
      read('../apps/web/evals/vitest.config.ts'),
      /include: \['evals\/\*\*\/\*\.eval\.ts'\]/,
    );
    assert.match(read('../apps/web/vitest.config.ts'), /include: \['\*\*\/\*\.test\.\{ts,tsx\}'\]/);
    assert.doesNotMatch(read('../.github/workflows/ci.yml'), /evals:menu-import/);
  });
});
