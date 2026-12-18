// The job that puts the menu chat's Edge Function on the hosted Supabase project, which also holds
// the real restaurant leads (docs/OPEN_QUESTIONS.md, Q45). It may deploy that one function and
// nothing else, and it keeps its approval gate: main only, through the environment whose required
// reviewer approves each run (docs/RUNBOOK.md, Menu chat).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The workflow's lines without comments, which never run. */
const code = read('../.github/workflows/functions-deploy-dev.yml')
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('#'))
  .join('\n');

describe('the function deploy job', () => {
  it('runs one Supabase command: deploying menu-chat', () => {
    const commands = [...code.matchAll(/\bsupabase (?=[a-z])(.*)$/gm)].map(([, rest]) => rest);
    assert.deepEqual(commands, [
      'functions deploy menu-chat --remote="${SUPABASE_PROJECT_REF}" --use-api --no-verify-jwt --agent no --yes',
    ]);
  });

  it('never deletes functions, sets secrets or touches the database', () => {
    for (const forbidden of [
      /--prune/,
      /secrets? set/i,
      /ANTHROPIC_API_KEY\s*[:=]/,
      /\bdb\b/,
      /psql/i,
    ]) {
      assert.doesNotMatch(code, forbidden);
    }
    assert.deepEqual(
      [...code.matchAll(/secrets\.([A-Z_]+)/g)].map(([, name]) => name),
      ['SUPABASE_ACCESS_TOKEN'],
    );
  });

  it('runs on main only, behind the approved environment', () => {
    assert.match(code, /^ {4}environment: abar-dev$/m);
    assert.match(code, /github\.ref == 'refs\/heads\/main'/);
    assert.doesNotMatch(code, /pull_request/);
  });

  it('turns off the JWT check in the local settings too', () => {
    assert.match(read('../supabase/config.jsonc'), /"menu-chat": \{\s*"verify_jwt": false/);
  });
});

describe('the menu chat evals job', () => {
  const evals = read('../.github/workflows/menu-chat-evals.yml')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  it('only starts by hand, on main, behind the approved environment', () => {
    assert.match(evals, /^on:\n {2}workflow_dispatch:/m);
    assert.doesNotMatch(evals, /^ {2}(?:push|pull_request|schedule|workflow_run):/m);
    assert.match(evals, /^ {4}environment: abar-dev$/m);
    assert.match(evals, /github\.ref == 'refs\/heads\/main'/);
  });

  it('gets the Claude key and nothing of Supabase, always with a cost limit', () => {
    assert.deepEqual(
      [...evals.matchAll(/secrets\.([A-Z_]+)/g)].map(([, name]) => name),
      ['ANTHROPIC_API_KEY'],
    );
    assert.match(evals, /--max-cost="\$\{MAX_COST\}"/);
    assert.match(evals, /--allow-net=api\.anthropic\.com /);
  });

  it('never puts an input straight into a command', () => {
    for (const [run] of evals.matchAll(/^ +run: [\s\S]*?(?=^ +- |$(?![\s\S]))/gm)) {
      assert.doesNotMatch(run, /\$\{\{/);
    }
  });
});
