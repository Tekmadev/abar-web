// The deploy job is the only way migrations reach the hosted Supabase project, and that project
// also holds the real restaurant leads (docs/OPEN_QUESTIONS.md, Q45). The free plan has no
// backups, so the job may apply migrations and nothing else: never the seed, a reset, tests or
// a dump of the data. It also keeps its approval gate: main only, through the environment whose
// required reviewer approves each run (docs/RUNBOOK.md, Supabase).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const WORKFLOW = new URL('../.github/workflows/db-deploy-dev.yml', import.meta.url);

/** The workflow's lines without comments, which never run. */
function workflowCode() {
  return readFileSync(WORKFLOW, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
}

describe('the database deploy job', () => {
  const code = workflowCode();

  it('runs only `supabase db push`', () => {
    const commands = [...code.matchAll(/\bsupabase\s+([a-z-]+)(?:\s+([a-z-]+))?/g)].map(
      ([, command, subcommand]) => `${command} ${subcommand ?? ''}`.trim(),
    );
    assert.ok(commands.length > 0, 'expected the job to call the Supabase CLI');
    assert.deepEqual([...new Set(commands)], ['db push']);
  });

  it('never seeds, resets, tests or dumps the database', () => {
    for (const forbidden of [
      /seed/i,
      /reset/i,
      /\btest\b/i,
      /psql/i,
      /pg_dump/i,
      /pg_restore/i,
      /--db-url/i,
      /--linked/i,
    ]) {
      assert.doesNotMatch(code, forbidden);
    }
  });

  it('runs on main only, behind the approved environment', () => {
    assert.match(code, /^ {4}environment: abar-dev$/m);
    assert.match(code, /github\.ref == 'refs\/heads\/main'/);
  });
});
