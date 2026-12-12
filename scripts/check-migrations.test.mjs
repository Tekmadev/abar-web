import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkMigrations } from './check-migrations.mjs';

const base = ['20261211231004_init.sql', '20261212040600_public_api.sql'];
const added = (name) => ({ status: 'A', path: `supabase/migrations/${name}` });

describe('checkMigrations', () => {
  it('accepts no changes, and new migrations after the newest on the base branch', () => {
    assert.deepEqual(checkMigrations({ baseFiles: base, changes: [] }), []);
    assert.deepEqual(
      checkMigrations({
        baseFiles: base,
        changes: [added('20261213090000_waitlist.sql'), added('20261213090100_waitlist_rls.sql')],
      }),
      [],
    );
  });

  it('accepts anything well named when the base branch has no migrations yet', () => {
    assert.deepEqual(
      checkMigrations({ baseFiles: [], changes: [added('20260101000000_first.sql')] }),
      [],
    );
  });

  it('refuses edits, deletions and renames of merged migrations', () => {
    const problems = checkMigrations({
      baseFiles: base,
      changes: [
        { status: 'M', path: 'supabase/migrations/20261212040600_public_api.sql' },
        { status: 'D', path: 'supabase/migrations/20261211231004_init.sql' },
      ],
    });
    assert.equal(problems.length, 2);
    assert.match(
      problems[0],
      /public_api\.sql: merged migrations are append-only \(git status M\)/,
    );
    assert.match(problems[1], /init\.sql: merged migrations are append-only \(git status D\)/);
  });

  it('refuses a new migration that sorts before or equal to the newest on the base branch', () => {
    const problems = checkMigrations({
      baseFiles: base,
      changes: [added('20261212000000_too_old.sql'), added('20261212040600_same_time.sql')],
    });
    assert.equal(problems.length, 2);
    assert.match(problems[0], /too_old\.sql: its timestamp must come after 20261212040600/);
    assert.match(problems[1], /same_time\.sql: its timestamp must come after 20261212040600/);
  });

  it('refuses badly named files', () => {
    for (const name of [
      'waitlist.sql',
      '2026121309_short.sql',
      '20261213090000_Waitlist.sql',
      '20261213090000_waitlist.txt',
    ]) {
      const problems = checkMigrations({ baseFiles: base, changes: [added(name)] });
      assert.equal(problems.length, 1, name);
      assert.match(problems[0], /name it <14-digit timestamp>_<snake_case>\.sql/);
    }
  });

  it('ignores files on the base branch that are not migrations', () => {
    assert.deepEqual(
      checkMigrations({
        baseFiles: ['.gitkeep', ...base],
        changes: [added('20261213090000_ok.sql')],
      }),
      [],
    );
  });
});
