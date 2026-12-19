#!/usr/bin/env node
// Redeeming at the same moment, with real connections (pgTAP runs on one, so it cannot):
//
//   1. eight Orders screens redeem one code at once: exactly one succeeds;
//   2. two screens redeem two rewards of one guest at once: one visit;
//   3. twelve wrong PINs at once on one screen: only five are tried;
//   4. one bill sent four times at once: the points are given once;
//   5. two screens type a guest's bill at once: one gives the points, the other asks first;
//   6. one purchase with points sent four times at once: one reward, paid for once;
//   7. two purchases at once with points for one: one reward.
//
//   pnpm test:race          against the local Supabase stack (`supabase db start`)
//
// ABAR_RACE_DB_URL points it at another database on this machine (scripts/race-db.mjs).
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { counts, fictionalPhones, run, tag, uid } from './race-db.mjs';

const SCREENS = Array.from({ length: 8 }, (_, index) => index + 1);
/** An account code of this run's own: they are one of a kind in the whole database. */
const ACCOUNT = Array.from({ length: 8 }, () => '23456789ABCDEFGH'[randomInt(16)]).join('');
const [PHONE] = fictionalPhones(1);

const setup = `
begin;
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id, 'authenticated', 'authenticated', anonymous, '{}', '{}', now(), now()
from (values (${uid('guest')}, false), ${SCREENS.map((n) => `(${uid(`tablet ${n}`)}, true)`).join(', ')}) u (id, anonymous);
insert into public.restaurants (id, slug, name, status, timezone, currency)
values (${uid('restaurant')}, '${tag}', 'Race Kitchen', 'live', 'America/Toronto', 'CAD');
insert into public.staff (id, restaurant_id, display_name, pin_hash)
values (${uid('staff')}, ${uid('restaurant')}, 'Ana', extensions.crypt('4827', extensions.gen_salt('bf', 4)));
insert into public.devices (id, restaurant_id, label, auth_user_id)
values ${SCREENS.map((n) => `(${uid(`screen ${n}`)}, ${uid('restaurant')}, 'Screen ${n}', ${uid(`tablet ${n}`)})`).join(', ')};
insert into private.staff_unlocks (device_id, staff_id, expires_at)
select d.id, ${uid('staff')}, now() + interval '5 minutes' from public.devices d where d.restaurant_id = ${uid('restaurant')};
insert into public.offers (id, restaurant_id, kind, title, reward_description)
values (${uid('offer')}, ${uid('restaurant')}, 'welcome', 'Welcome gift', 'A free dessert');
insert into public.offers (id, restaurant_id, kind, title, reward_description, points_price)
values (${uid('treat')}, ${uid('restaurant')}, 'custom', 'Free coffee', '', 500);
insert into public.guests (id, user_id, first_name, phone_e164, email)
values (${uid('guest')}, ${uid('guest')}, 'Mary', '${PHONE}', 'mary@example.test');
insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
values (${uid('guest')}, 'terms-2026-12', 'privacy-2026-12', 'app_sign_up');
insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
select id, ${uid('offer')}, ${uid('guest')}, ${uid('restaurant')}, code, now() + interval '14 days', '{}'
from (values (${uid('one')}, 'RACE22'), (${uid('two')}, 'RACE33'), (${uid('three')}, 'RACE44')) r (id, code);
insert into private.account_codes (guest_id, code) values (${uid('guest')}, '${ACCOUNT}');
commit;`;

const cleanUp = `
begin;
set local abar.allow_append_only_change = 'on';
delete from public.points_ledger where restaurant_id = ${uid('restaurant')};
delete from public.bills where restaurant_id = ${uid('restaurant')};
delete from public.redemption_attempts where restaurant_id = ${uid('restaurant')};
delete from public.rewards where restaurant_id = ${uid('restaurant')};
delete from public.guests where id = ${uid('guest')};
delete from public.restaurants where id = ${uid('restaurant')};
delete from auth.users where id in (${uid('guest')}, ${SCREENS.map((n) => uid(`tablet ${n}`)).join(', ')});
commit;`;

/**
 * One call as an Orders screen, or as the guest. The transaction stays open a moment after it, so
 * every other call has started before the first one commits.
 */
const as = (who, call) => `
begin;
select set_config('request.jwt.claims', json_build_object('sub', ${uid(who === 'guest' ? who : `tablet ${who}`)}, 'role', 'authenticated', 'is_anonymous', ${who !== 'guest'})::text, true) \\g /dev/null
set local role authenticated;
select ${call};
select pg_sleep(0.4) \\g /dev/null
commit;`;

const answersOf = async (calls) =>
  (await Promise.all(calls.map(([who, call]) => run(as(who, call))))).map((text) =>
    JSON.parse(text),
  );

await run(setup);
try {
  const same = await answersOf(SCREENS.map((n) => [n, `public.redeem_reward('RACE22')`]));
  assert.equal(same.filter((answer) => answer.ok).length, 1, 'exactly one screen redeems the code');
  assert.deepEqual(
    [...new Set(same.filter((answer) => !answer.ok).map((answer) => answer.error))],
    ['already_redeemed'],
    'every other one hears that it was used',
  );
  assert.deepEqual(
    await counts(`
      (select count(*) from public.redemption_attempts where reward_id = ${uid('one')} and result = 'redeemed'),
      (select visit_count from public.guest_restaurants where guest_id = ${uid('guest')}),
      (select count(*) from public.points_ledger where guest_id = ${uid('guest')})`),
    [1, 1, 0],
    'one redemption and one visit are kept, and no points',
  );
  console.log('ok: eight screens, one code, redeemed once');

  // A new day for the guest, then two rewards at once.
  await run(
    `update public.guest_restaurants set last_visit_at = now() - interval '2 days' where guest_id = ${uid('guest')};`,
  );
  const both = await answersOf([
    [1, `public.redeem_reward('RACE33')`],
    [2, `public.redeem_reward('RACE44')`],
  ]);
  assert.ok(
    both.every((answer) => answer.ok),
    'both rewards are redeemed',
  );
  assert.deepEqual(
    await counts(
      `(select visit_count from public.guest_restaurants where guest_id = ${uid('guest')})`,
    ),
    [2],
    'one of them counts the visit',
  );
  console.log('ok: two rewards at once, one visit');

  const pins = await answersOf(
    Array.from({ length: 12 }, () => [3, `public.unlock_redeem('9999')`]),
  );
  assert.ok(
    pins.every((answer) => !answer.ok),
    'no wrong PIN unlocks the screen',
  );
  assert.deepEqual(
    await counts(
      `(select count(*) from public.redemption_attempts where device_id = ${uid('screen 3')} and result = 'invalid_pin')`,
    ),
    [5],
    'only five of the twelve were tried',
  );
  console.log('ok: twelve wrong PINs at once, five tried');

  const bill = (cents, request) => `public.add_bill('${ACCOUNT}', ${cents}, ${uid(request)})`;
  const points = `(select points_balance from public.guest_restaurants where guest_id = ${uid('guest')})`;
  const bills = `(select count(*) from public.bills where guest_id = ${uid('guest')})`;
  const resent = await answersOf(Array.from({ length: 4 }, () => [4, bill(6495, 'bill one')]));
  assert.ok(
    resent.every((answer) => answer.ok && answer.bill.id === resent[0].bill.id),
    'each answer is the same bill',
  );
  assert.deepEqual(await counts(`${bills}, ${points}`), [1, 649], 'its points are given once');
  console.log('ok: one bill sent four times, points given once');

  // That visit is over; on the next one two screens type the bill.
  await run(
    `update public.bills set created_at = now() - interval '1 day' where guest_id = ${uid('guest')};`,
  );
  const typed = await answersOf([
    [5, bill(4000, 'bill two')],
    [6, bill(4000, 'bill three')],
  ]);
  assert.deepEqual(
    typed.map((answer) => answer.error ?? 'given').sort(),
    ['confirm_again', 'given'],
    'one screen gives the points and the other asks whether it is another bill',
  );
  assert.deepEqual(await counts(`${bills}, ${points}`), [2, 1049], 'the bill counts once');
  console.log("ok: two screens, one guest's bill, points given once");

  const buy = (request) => [
    'guest',
    `public.claim_points_reward(${uid('treat')}, 500, ${uid(request)})`,
  ];
  const bought = `(select count(*) from public.rewards where offer_id = ${uid('treat')})`;
  const sent = await answersOf(Array.from({ length: 4 }, () => buy('treat one')));
  assert.ok(
    sent.every((answer) => answer.ok && answer.reward.id === sent[0].reward.id),
    'each answer is the same reward',
  );
  assert.deepEqual(await counts(`${bought}, ${points}`), [1, 549], 'it is paid for once');
  console.log('ok: one purchase sent four times, points taken once');

  const two = await answersOf([buy('treat two'), buy('treat three')]);
  assert.deepEqual(
    two.map((answer) => answer.error ?? 'bought').sort(),
    ['bought', 'not_enough_points'],
    'points for one reward buy one',
  );
  assert.deepEqual(await counts(`${bought}, ${points}`), [2, 49], 'and never go below zero');
  console.log('ok: two purchases at once, points for one');
} finally {
  await run(cleanUp);
}
