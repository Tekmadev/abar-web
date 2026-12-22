import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Calls, callsTable, percentile, problems } from './load-report.mjs';
import { id, seedWorld, WORLD } from './load-world.mjs';

const stage = { name: 'An evening', errorShare: 0, timed: true };
const limits = { default: 300, place_order: 500 };

function calls(times, failures = []) {
  const kept = new Calls();
  for (const [name, ms] of times) kept.took(name, ms);
  for (const [name, reason] of failures) kept.failed(name, reason);
  return kept.rows();
}

test('percentiles are the nearest rank', () => {
  const hundred = Array.from({ length: 100 }, (_, index) => index + 1);
  assert.equal(percentile(hundred, 0.5), 50);
  assert.equal(percentile(hundred, 0.95), 95);
  assert.equal(percentile([7], 0.99), 7);
  assert.equal(percentile([], 0.95), 0);
});

test('a stage within its limits passes', () => {
  assert.deepEqual(
    problems(
      stage,
      calls([
        ['menu', 120],
        ['place_order', 450],
      ]),
      limits,
    ),
    [],
  );
});

test('a slow call fails a timed stage, and only that', () => {
  const rows = calls([['menu', 301]]);
  assert.match(problems(stage, rows, limits)[0], /menu took 301 ms/);
  assert.deepEqual(problems({ ...stage, timed: false }, rows, limits), []);
});

test('failed calls count against the share a stage allows, with the first reason', () => {
  const rows = calls(
    [['menu', 10]],
    [
      ['menu', 'HTTP 500'],
      ['menu', 'HTTP 503'],
    ],
  );
  assert.equal(rows[0].count, 3);
  assert.match(problems(stage, rows, limits)[0], /2 of 3 calls failed, menu: HTTP 500/);
  assert.deepEqual(problems({ ...stage, errorShare: 0.7 }, rows, limits), []);
});

test('a stage that asked nothing does not pass', () => {
  assert.match(problems(stage, calls([]), limits)[0], /nothing was asked/);
});

test('the table lists the slowest call first', () => {
  const lines = callsTable(
    calls([
      ['quick', 5],
      ['slow', 1234.5],
    ]),
  ).split('\n');
  assert.match(lines[2], /^\| `slow` \| 1 \| 1,235 /);
  assert.match(lines[3], /^\| `quick` /);
});

test('ids are version 4 uuids, the same for the same name', () => {
  assert.match(id('r1'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id('r1'), id('r1'));
  assert.notEqual(id('r1'), id('r2'));
});

test('the world is fictional: only 555-01xx numbers', () => {
  const sql = seedWorld();
  // An area code, then 555-0100 to 555-0199: the numbers kept for stories.
  assert.ok(
    sql.includes(
      `'+1' || (201 + (n - 1) / 100) || '555' || lpad((100 + (n - 1) % 100)::text, 4, '0')`,
    ),
  );
  assert.equal(/\+\d{7,}/.test(sql), false);
  assert.equal(/@(?!example\.test)/.test(sql), false);
  assert.ok(WORLD.restaurants === 50 && WORLD.diners === 500);
});
