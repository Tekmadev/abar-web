#!/usr/bin/env node
// Friends ordering together at the same moment, with real connections (pgTAP runs on one, so it
// cannot):
//
//   1. six guests add a dish at once: every dish is kept;
//   2. the host sends while the others add: each dish is in the round or still waiting, never lost;
//   3. one round sent four times at once: one order;
//   4. two rounds served at once: each guest earns for both, and nobody waits for ever;
//   5. one guest joins two groups at once: they are in one;
//   6. a host lets someone in while that guest joins another group: they are in one;
//   7. everyone leaves at once: the group has one host to the end, and then ends.
//
//   pnpm test:race          against the local Supabase stack (`supabase db start`)
//
// ABAR_RACE_DB_URL points it at another database on this machine (scripts/race-db.mjs).
import assert from 'node:assert/strict';
import { counts, fictionalPhones, run, tag, uid } from './race-db.mjs';

const GUESTS = ['Ana', 'Ben', 'Chloe', 'Dev', 'Ema', 'Finn'];
const phones = fictionalPhones(GUESTS.length);
const list = (make) => GUESTS.map(make).join(', ');

const setup = `
begin;
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id, 'authenticated', 'authenticated', false, '{}', '{}', now(), now()
from (values ${list((name) => `(${uid(name)})`)}) u (id);
insert into public.restaurants (id, slug, name, status, timezone, currency)
values (${uid('restaurant')}, '${tag}', 'Race Kitchen', 'live', 'America/Toronto', 'CAD');
insert into public.dining_tables (id, restaurant_id, label)
values (${uid('table 1')}, ${uid('restaurant')}, '1'), (${uid('table 2')}, ${uid('restaurant')}, '2');
insert into public.menus (id, restaurant_id, name, status, published_at)
values (${uid('menu')}, ${uid('restaurant')}, 'All day', 'published', now());
insert into public.menu_sections (id, menu_id, restaurant_id, name, position)
values (${uid('section')}, ${uid('menu')}, ${uid('restaurant')}, 'Mains', 1);
insert into public.menu_items (id, section_id, restaurant_id, name, base_price_cents)
values (${uid('dish')}, ${uid('section')}, ${uid('restaurant')}, 'Noodles', 1000);
insert into public.guests (id, user_id, first_name, phone_e164, email)
values ${list((name, n) => `(${uid(name)}, ${uid(name)}, '${name}', '${phones[n]}', '${name.toLowerCase()}@example.test')`)};
insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
values ${list((name) => `(${uid(name)}, 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')`)};
commit;`;

const cleanUp = `
begin;
set local abar.allow_append_only_change = 'on';
delete from public.points_ledger where restaurant_id = ${uid('restaurant')};
delete from public.orders where restaurant_id = ${uid('restaurant')};
delete from private.group_orders where restaurant_id = ${uid('restaurant')};
delete from public.guests where id in (${list(uid)});
delete from public.restaurants where id = ${uid('restaurant')};
delete from auth.users where id in (${list(uid)});
commit;`;

/**
 * One call as a guest. The transaction stays open a moment after it, so every other call has started
 * before the first one commits.
 */
const as = (who, call) => `
begin;
select set_config('request.jwt.claims', json_build_object('sub', ${uid(who)}, 'role', 'authenticated', 'is_anonymous', false)::text, true) \\g /dev/null
set local role authenticated;
select ${call};
select pg_sleep(0.3) \\g /dev/null
commit;`;

const answer = async ([who, call]) => JSON.parse(await run(as(who, call)));
const answersOf = (calls) => Promise.all(calls.map(answer));

const start = (table, request) =>
  `public.start_group_order('${tag}', ${uid(table)}, ${uid(request)})`;
const join = (group) => `public.join_group_order('${group.code}')`;
const add = (
  group,
  line,
) => `public.save_group_line('${group.id}', ${uid(line)}, jsonb_build_object(
  'itemId', ${uid('dish')}, 'variantId', null, 'optionIds', '[]'::jsonb, 'quantity', 1, 'notes', null))`;
const send = (group, version, request) =>
  `public.send_group_order('${group.id}', ${version}, ${uid(request)})`;
const read = (group) => `public.get_group_order('${group.id}')`;
const leave = (group) => `public.leave_group_order('${group.id}')`;

/** Dishes waiting and dishes sent, whoever added them. */
const dishes = (group) =>
  counts(`(select count(*) from private.group_lines where group_id = '${group.id}' and order_id is null),
    (select count(*) from public.order_items i join public.orders o on o.id = i.order_id where o.group_id = '${group.id}')`);
/** In how many open groups a guest is. */
const groupsOf = (who) =>
  counts(`(select count(*) from private.group_members m join private.group_orders g on g.id = m.group_id
    where m.guest_id = ${uid(who)} and m.status = 'in' and private.group_status(g) <> 'closed')`);

await run(setup);
try {
  const [host, ...friends] = GUESTS;
  const { group } = await answer([host, start('table 1', 'first group')]);
  const joined = await answersOf(friends.map((who) => [who, join(group)]));
  assert.ok(
    joined.every((one) => one.ok),
    'five friends join at once',
  );
  assert.equal(
    new Set((await answer([host, read(group)])).group.members.map((member) => member.seat)).size,
    GUESTS.length,
    'each with a seat of their own',
  );

  await answersOf(GUESTS.map((who) => [who, add(group, `first ${who}`)]));
  assert.deepEqual(await dishes(group), [GUESTS.length, 0], 'every dish is there');
  console.log('ok: six guests add a dish at once, six dishes');

  // The host sends what they see, again and again, while the others keep adding.
  let rounds = 0;
  let added = GUESTS.length;
  for (let turn = 1; rounds < 2; turn += 1) {
    assert.ok(turn <= 10, 'the host gets a round sent');
    const { cart_version: version } = (await answer([host, read(group)])).group;
    const [sent, ...saved] = await answersOf([
      [host, send(group, version, `round ${turn}`)],
      ...friends.map((who) => [who, add(group, `turn ${turn} ${who}`)]),
    ]);
    assert.ok(
      saved.every((one) => one.ok),
      'adding never fails because someone sends',
    );
    added += saved.length;
    if (sent.ok) rounds += 1;
    else assert.equal(sent.error, 'changed', 'a round that changed meanwhile is not sent');
    const [waiting, inRounds] = await dishes(group);
    assert.equal(waiting + inRounds, added, 'each dish is in a round or still waiting');
    if (!sent.ok) {
      const { cart_version: now } = (await answer([host, read(group)])).group;
      const quiet = await answer([host, send(group, now, `quiet ${turn}`)]);
      assert.ok(quiet.ok, 'and it goes when nobody adds');
      rounds += 1;
      await answersOf(friends.map((who) => [who, add(group, `after ${turn} ${who}`)]));
      added += friends.length;
    }
  }
  console.log('ok: sending while others add, no dish lost');

  const { cart_version: version } = (await answer([host, read(group)])).group;
  const resent = await answersOf(
    Array.from({ length: 4 }, () => [host, send(group, version, 'once')]),
  );
  assert.ok(
    resent.every((one) => one.ok && one.order.id === resent[0].order.id),
    'each answer is the same order',
  );
  assert.equal(resent.filter((one) => !one.replayed).length, 1, 'placed once');
  console.log('ok: one round sent four times, one order');

  // The kitchen serves every round in the same moment.
  const orders = (
    await run(`select id from public.orders where restaurant_id = ${uid('restaurant')};`)
  ).split('\n');
  for (const status of ['accepted', 'preparing', 'ready']) {
    await run(
      `update public.orders set status = '${status}' where restaurant_id = ${uid('restaurant')};`,
    );
  }
  await Promise.all(
    orders.map((id) =>
      run(
        `begin; update public.orders set status = 'served' where id = '${id}'; select pg_sleep(0.3) \\g /dev/null\ncommit;`,
      ),
    ),
  );
  assert.deepEqual(
    await counts(`
      (select sum(delta) from public.points_ledger where restaurant_id = ${uid('restaurant')}),
      (select count(distinct guest_id) from public.points_ledger where restaurant_id = ${uid('restaurant')}),
      (select max(visit_count) from public.guest_restaurants where restaurant_id = ${uid('restaurant')})`),
    [added * 100, GUESTS.length, 1],
    'every dish earns its points once, and it is one visit for each',
  );
  console.log(`ok: ${orders.length} rounds served at once, points for each guest`);

  await answersOf(GUESTS.map((who) => [who, leave(group)]));
  assert.deepEqual(
    await counts(`
      (select count(*) from private.group_members where group_id = '${group.id}' and status = 'in'),
      (select count(*) from private.group_members where group_id = '${group.id}' and is_host),
      (select closed_at is not null from private.group_orders where id = '${group.id}')`),
    [0, 1, true],
    'nobody is left and the group has ended',
  );
  console.log('ok: everyone leaves at once, the group ends');

  const [{ group: one }, { group: other }] = await answersOf([
    ['Ana', start('table 1', 'group one')],
    ['Ben', start('table 2', 'group two')],
  ]);
  const both = await answersOf([
    ['Chloe', join(one)],
    ['Chloe', join(other)],
  ]);
  assert.deepEqual(
    both.map((joining) => joining.error ?? 'in').sort(),
    ['in', 'in_another_group'],
    'the second one is refused',
  );
  assert.deepEqual(await groupsOf('Chloe'), [1], 'so Chloe is in one group');
  console.log('ok: two groups joined at once, in one');

  const asked = await answer(['Dev', `public.ask_to_join_group('${one.id}')`]);
  assert.equal(asked.status, 'asking', 'Dev asks to join the first group');
  const dev = (await answer(['Ana', read(one)])).group.members.find(
    (member) => member.status === 'asking',
  );
  const [letIn, joining] = await answersOf([
    ['Ana', `public.answer_join_request('${one.id}', '${dev.id}', true)`],
    ['Dev', join(other)],
  ]);
  assert.deepEqual(
    [letIn.error ?? 'in', joining.error ?? 'in'].sort(),
    ['in', 'in_another_group'],
    'either the host was first or Dev was',
  );
  assert.deepEqual(await groupsOf('Dev'), [1], 'Dev is in one group');
  console.log('ok: let in here while joining there, in one');
} finally {
  await run(cleanUp);
}
