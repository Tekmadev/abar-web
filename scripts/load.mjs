#!/usr/bin/env node
// The load test: one busy evening on Abar's database, then five times that (docs/LOAD_TEST.md).
//
//   supabase start && pnpm test:load
//
// 500 people have the menu of one of 50 restaurants open and look at it again every half minute,
// 2,000 orders an hour are placed and worked through, every diner who ordered asks for their order
// every five seconds, and 50 Orders screens load their board on every change. The calls are the ones
// the site and the app make, through the same API. It fills the database with a fictional season
// first, so it runs only against a stack on this machine that is thrown away afterwards: any other
// address is refused.
import { execFile } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

import { Calls, callsTable, problems, table } from './load-report.mjs';
import { hasSizes, id, seedWorld, WORLD } from './load-world.mjs';

const exec = promisify(execFile);
const short = process.argv.includes('--short');

const STAGES = [
  { name: 'A busy evening', scale: 1, seconds: short ? 30 : 180, errorShare: 0, timed: true },
  { name: 'Five times that', scale: 5, seconds: short ? 20 : 120, errorShare: 0.01, timed: false },
];
/** 95 of 100 calls answer within this many milliseconds on a busy evening. */
const LIMITS = { default: 400, place_order: 600 };

const ORDERS_PER_HOUR = 2000;
const LOOK_AGAIN_SECONDS = 30;
const ORDER_POLL_MS = 5000; // ORDER_POLL_MS in components/diner/order-live.tsx
const BOARD_POLL_MS = 30_000; // BOARD_POLL_MS in components/orders/use-orders-live.ts
const KITCHEN_STEP_MS = 6000;
const STEPS = ['new', 'accepted', 'preparing', 'ready', 'served'];

// ---------------------------------------------------------------------------------------------
// The stack on this machine
// ---------------------------------------------------------------------------------------------

async function localStack() {
  const { stdout } = await exec('supabase', ['status', '-o', 'env']);
  const env = Object.fromEntries(
    [...stdout.matchAll(/^([A-Z_]+)="?([^"\n]*)"?$/gm)].map(([, name, value]) => [name, value]),
  );
  const stack = {
    api: env.API_URL,
    db: env.DB_URL,
    key: env.PUBLISHABLE_KEY ?? env.ANON_KEY,
    secret: env.JWT_SECRET,
  };
  for (const [name, value] of Object.entries(stack)) {
    if (!value) throw new Error(`supabase status does not tell ${name}`);
  }
  for (const address of [stack.api, stack.db]) {
    if (!['127.0.0.1', 'localhost'].includes(new URL(address).hostname)) {
      throw new Error(
        'This test fills the database: it runs only against a stack on this machine.',
      );
    }
  }
  return stack;
}

const stack = await localStack();

/** SQL as the stack's superuser, who may turn triggers off for the seed. */
function sql(text) {
  const url = new URL(stack.db);
  url.username = 'supabase_admin';
  return new Promise((resolve, reject) => {
    const child = execFile(
      'psql',
      ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', url.href],
      { maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim() || error.message));
        else resolve(stdout.trim());
      },
    );
    child.stdin.end(text);
  });
}

/** An access token like the ones Supabase Auth gives, for an account the seed made. */
function token(name, anonymous) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
    sub: id(name),
    role: 'authenticated',
    aud: 'authenticated',
    is_anonymous: anonymous,
    iat: now,
    exp: now + 7200,
  })}`;
  return `${body}.${createHmac('sha256', stack.secret).update(body).digest('base64url')}`;
}

// ---------------------------------------------------------------------------------------------
// The calls
// ---------------------------------------------------------------------------------------------

let calls = new Calls();

/** Asks, keeps how long it took, and answers with the body; null when it failed. */
async function ask(name, path, { method = 'POST', body, as, headers = {} } = {}) {
  const started = performance.now();
  try {
    const response = await fetch(`${stack.api}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: stack.key,
        ...(as ? { authorization: `Bearer ${as}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} ${text.slice(0, 200)}`);
    calls.took(name, performance.now() - started);
    return method === 'HEAD' ? response.headers : text === '' ? '' : JSON.parse(text);
  } catch (error) {
    calls.failed(name, error.message);
    return null;
  }
}

const rpc = (name, body, as) => ask(name, `rpc/${name}`, { body, as });
const any = (count) => 1 + Math.floor(Math.random() * count);

const diners = Array.from({ length: WORLD.diners }, (_, index) => {
  const account = index < WORLD.accounts;
  const name = `${account ? 'guest' : 'diner'}${index + 1}`;
  return { account, token: token(name, !account) };
});
const tablets = Array.from({ length: WORLD.restaurants }, (_, index) =>
  token(`tablet${index + 1}`, true),
);
const board = (restaurant) => rpc('get_orders_board', {}, tablets[restaurant - 1]);

/** What opening a restaurant's page asks for (app/(diner)/r/[slug]/page.tsx). */
async function openMenu(diner) {
  const slug = { p_slug: `load-${any(WORLD.restaurants)}` };
  const answers = [rpc('get_restaurant_profile', slug), rpc('get_published_menu', slug)];
  if (diner.account) answers.push(rpc('get_my_rewards', {}, diner.token));
  await Promise.all(answers);
  if (!diner.account) return;
  await rpc('record_restaurant_open', slug, diner.token);
  // The app's count of a guest's rewards, and the site's check of the terms: both read a table and
  // leave it to its policy to find the guest's own rows.
  await ask('count of my rewards', 'rewards?select=id&status=eq.active', {
    method: 'HEAD',
    as: diner.token,
    headers: { prefer: 'count=exact' },
  });
  await ask('my accepted terms', 'legal_acceptances?select=id&limit=1', {
    method: 'GET',
    as: diner.token,
  });
}

function someLines(restaurant) {
  return Array.from({ length: any(4) }, () => {
    const [section, dish] = [any(WORLD.sections), any(WORLD.dishesPerSection)];
    const name = `${restaurant}-${section}-${dish}`;
    const group = ((section + dish) % 6) + 1;
    return {
      itemId: id(`i${name}`),
      variantId: hasSizes(section, dish) ? id(`v${name}-2`) : null,
      optionIds: Math.random() < 0.5 ? [id(`o${restaurant}-${group}-${any(5)}`)] : [],
      quantity: any(2),
      notes: null,
    };
  });
}

/** One order from the table to the plate: the diner watches it, the kitchen moves it. */
async function orderAndEat(diner) {
  const restaurant = any(WORLD.restaurants);
  const answer = await rpc(
    'place_order',
    {
      p_order: {
        restaurantSlug: `load-${restaurant}`,
        tableId: id(`t${restaurant}-${any(WORLD.tables)}`),
        channel: diner.account ? 'app' : 'web',
        lines: someLines(restaurant),
        idempotencyKey: randomUUID(),
      },
    },
    diner.token,
  );
  if (answer === null) return;
  if (answer.ok !== true) {
    calls.failed('place_order', JSON.stringify(answer.issues));
    return;
  }
  const order = answer.order.id;
  // What it gives them: someone with an account may tap for it (the welcome gift, the points).
  if (diner.account) {
    await rpc('claim_order_perks', { p_order_id: order, p_source: 'app_claim' }, diner.token);
  }
  await board(restaurant);

  let served = false;
  const watching = (async () => {
    while (!served) {
      await sleep(ORDER_POLL_MS);
      // The order's page asks for both each time (app/(diner)/r/[slug]/order/[id]/page.tsx).
      await Promise.all([
        rpc('get_my_order', { p_order_id: order }, diner.token),
        rpc('get_my_order_perks', { p_order_id: order }, diner.token),
      ]);
    }
  })();
  for (let step = 1; step < STEPS.length; step += 1) {
    await sleep(KITCHEN_STEP_MS);
    const moved = await rpc(
      'set_order_status',
      { p_order_id: order, p_from: STEPS[step - 1], p_to: STEPS[step] },
      tablets[restaurant - 1],
    );
    if (moved !== null && moved.ok !== true) calls.failed('set_order_status', moved.error);
    await board(restaurant);
  }
  served = true;
  await watching;
}

// ---------------------------------------------------------------------------------------------
// The evening
// ---------------------------------------------------------------------------------------------

/** How busy the database's container is, where there is one to ask. */
async function databaseLoad() {
  try {
    const { stdout: names } = await exec('docker', ['ps', '-qf', 'name=supabase_db_']);
    const { stdout } = await exec('docker', [
      'stats',
      '--no-stream',
      '--format',
      '{{.CPUPerc}} of one core, {{.MemUsage}}',
      names.trim(),
    ]);
    return stdout.trim();
  } catch {
    return 'not measured';
  }
}

async function run(stage) {
  calls = new Calls();
  const until = Date.now() + stage.seconds * 1000;
  const on = () => Date.now() < until;
  const flows = [];

  for (const diner of diners) {
    flows.push(
      (async () => {
        const pause = (LOOK_AGAIN_SECONDS * 1000) / stage.scale;
        await sleep(Math.random() * pause);
        while (on()) {
          await openMenu(diner);
          await sleep(pause * (0.5 + Math.random()));
        }
      })(),
    );
  }
  for (let restaurant = 1; restaurant <= WORLD.restaurants; restaurant += 1) {
    flows.push(
      (async () => {
        await sleep(Math.random() * BOARD_POLL_MS);
        while (on()) {
          await board(restaurant);
          await sleep(BOARD_POLL_MS);
        }
      })(),
    );
  }
  flows.push(
    (async () => {
      const between = 3_600_000 / (ORDERS_PER_HOUR * stage.scale);
      const orders = [];
      for (let turn = 0; on(); turn += 1) {
        orders.push(orderAndEat(diners[(turn * 7) % diners.length]));
        await sleep(between);
      }
      await Promise.all(orders);
    })(),
  );

  await sleep((stage.seconds * 1000) / 2);
  const load = await databaseLoad();
  await Promise.all(flows);
  return { rows: calls.rows(), load };
}

const started = performance.now();
await sql(seedWorld());
const size = await sql('select pg_size_pretty(pg_database_size(current_database()))');
console.log(`Made the world in ${Math.round((performance.now() - started) / 1000)} s (${size}).`);

// On Supabase's smallest paid computer the database has two cores and 1 GB. ABAR_LOAD_CPUS and
// ABAR_LOAD_MEMORY hold the container to that, once the world is made.
if (process.env.ABAR_LOAD_CPUS) {
  const { stdout: names } = await exec('docker', ['ps', '-qf', 'name=supabase_db_']);
  const memory = process.env.ABAR_LOAD_MEMORY ?? '1g';
  await exec('docker', [
    'update',
    '--cpus',
    process.env.ABAR_LOAD_CPUS,
    '--memory',
    memory,
    '--memory-swap',
    memory,
    names.trim(),
  ]);
}

// One call of each kind first, so a wrong key or a wrong world shows at once.
await openMenu(diners[0]);
await board(1);
const wrong = calls.rows().find((row) => row.errors > 0);
if (wrong) throw new Error(`${wrong.name} does not work: ${wrong.firstError}`);

const report = [`## Load test\n\nDatabase: ${size} before the evening.`];
const failures = [];
for (const stage of STAGES) {
  await sql('select extensions.pg_stat_statements_reset()');
  const { rows, load } = await run(stage);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  failures.push(...problems(stage, rows, LIMITS));
  const slowest = await sql(`
    select regexp_replace(left(query, 110), '\\s+', ' ', 'g') || '\t' || calls || '\t'
      || round(mean_exec_time::numeric, 1) || '\t' || round(total_exec_time::numeric / 1000, 1)
    from extensions.pg_stat_statements
    where query not ilike '%pg_stat_statements%'
    order by total_exec_time desc limit 8`);
  report.push(
    `### ${stage.name}\n\n${ORDERS_PER_HOUR * stage.scale} orders an hour, ${WORLD.diners} people on a menu, ` +
      `${Math.round(total / stage.seconds)} calls a second. Database halfway: ${load}.`,
    callsTable(rows),
    '<details><summary>Where the database spent its time</summary>\n',
    table(
      ['Statement', 'Calls', 'Mean (ms)', 'Total (s)'],
      slowest
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [query, ...numbers] = line.split('\t');
          return [`\`${query.replaceAll('|', '\\|').replaceAll('`', '')}\``, ...numbers];
        }),
    ),
    '</details>',
  );
}
report.push(
  failures.length === 0
    ? `**It holds.** On a busy evening 95 of 100 calls answer within ${LIMITS.default} ms, and orders within ${LIMITS.place_order} ms.`
    : `**It does not hold yet.**\n\n${failures.map((failure) => `- ${failure}`).join('\n')}`,
);

const text = report.join('\n\n');
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
if (failures.length > 0) process.exitCode = 1;
