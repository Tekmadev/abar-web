// Real connections to a database on this machine, for what must hold when several phones or screens
// act at the same moment: scripts/redeem-race.mjs and scripts/group-race.mjs.
//
// ABAR_RACE_DB_URL points them at another database on this machine, such as a scratch Postgres with
// every migration. They write rows and delete them again, so any other host is refused.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';

// The well-known password of the local Supabase stack; it never leaves the machine.
const LOCAL_SUPABASE_DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const url = process.env.ABAR_RACE_DB_URL || LOCAL_SUPABASE_DB;
const psql = process.env.PSQL || 'psql';

const { hostname, searchParams } = new URL(url);
const host = searchParams.get('host') ?? hostname;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(host) && !host.startsWith('/')) {
  console.error('This test writes to the database: it runs only against one on this machine.');
  process.exit(1);
}

/** Runs SQL on a connection of its own and answers its output. */
export function run(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn(psql, ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', url], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (data) => (out += data));
    child.stderr.on('data', (data) => (err += data));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `psql ended with ${code}`));
    });
    child.stdin.end(sql);
  });
}

/** One run's own name, so that two runs never meet. */
export const tag = `race-${Date.now().toString(36)}${randomInt(36 ** 3).toString(36)}`;

/** The same id for the same name within one run. */
export const uid = (name) =>
  `overlay(overlay(md5('${tag}:${name}') placing '4' from 13) placing '8' from 17)::uuid`;

/** Different phone numbers nobody has (555-01xx). */
export function fictionalPhones(count) {
  const first = randomInt(100);
  return Array.from(
    { length: count },
    (_, index) => `+1416555${String(100 + ((first + index) % 100)).padStart(4, '0')}`,
  );
}

/** The answers to some SQL expressions, as an array. */
export const counts = async (sql) => JSON.parse(await run(`select json_build_array(${sql});`));
