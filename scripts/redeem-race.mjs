#!/usr/bin/env node
// Redeeming at the same moment, with real connections (pgTAP runs on one, so it cannot):
//
//   1. eight Orders screens redeem one code at once: exactly one succeeds;
//   2. two screens redeem two rewards of one guest at once: one visit;
//   3. twelve wrong PINs at once on one screen: only five are tried;
//   4. one bill sent four times at once: the points are given once;
//   5. two screens type a guest's bill at once: one gives the points, the other asks first;
//   6. one purchase with points sent four times at once: one reward, paid for once;
//   7. two purchases at once with points for one: one reward;
//   8. two first orders accepted at once: one welcome gift;
//   9. an order accepted while its guest signs up for it: one welcome gift;
//  10. an order claimed four times at once: one gift, and its points once;
//  11. an order claimed while its bill is typed: one gift, and no meal counted twice;
//  12. a bill typed while the kitchen accepts that guest's order: both go through, and one gift;
//  13. a bill typed while a guest signs in and their order follows them: both go through too;
//  14. an account deleted while its reward is redeemed, or its bill typed: both go through, and
//      nothing of the guest is left;
//  15. a bill typed while its guest's account goes: the account goes, and no bill is made;
//  16. an account deleted twice at once: once.
//
//   pnpm test:race          against the local Supabase stack (`supabase db start`)
//
// ABAR_RACE_DB_URL points it at another database on this machine (scripts/race-db.mjs).
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { counts, fictionalPhones, run, tag, uid } from './race-db.mjs';

const SCREENS = Array.from({ length: 8 }, (_, index) => index + 1);
/** An account code of this run's own: they are one of a kind in the whole database. */
const accountCode = () =>
  Array.from({ length: 8 }, () => '23456789ABCDEFGH'[randomInt(16)]).join('');
const ACCOUNT = accountCode();
/** Who comes for the first time, each with a first order or two of their own. */
const NEWCOMERS = ['ann', 'bob', 'cem', 'dee', 'eve', 'fay', 'gus', 'hal', 'ivy', 'jan'];
const NEWCOMER_CODES = Object.fromEntries(NEWCOMERS.map((who) => [who, accountCode()]));
const [PHONE, ...PHONES] = fictionalPhones(1 + NEWCOMERS.length);
/** A meal of $25.00, by who placed it; `theirs` when they had signed up before. */
const ORDERS = [
  { name: 'ann one', who: 'ann', theirs: true, status: 'new' },
  { name: 'ann two', who: 'ann', theirs: true, status: 'new' },
  { name: 'bob one', who: 'bob', theirs: false, status: 'new' },
  { name: 'cem one', who: 'cem', theirs: false, status: 'served' },
  { name: 'dee one', who: 'dee', theirs: false, status: 'served' },
  { name: 'eve one', who: 'eve', theirs: true, status: 'new' },
];

/** What fay's browser, not signed in yet, hands to their account to take its order along. */
const TICKET = randomBytes(32).toString('hex');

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
${NEWCOMERS.map(
  (who, at) => `
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (${uid(who)}, 'authenticated', 'authenticated', false, '{}', '{}', now(), now());
insert into public.guests (id, user_id, first_name, phone_e164, email)
values (${uid(who)}, ${uid(who)}, '${who}', '${PHONES[at]}', '${who}@example.test');
insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
values (${uid(who)}, 'terms-2026-12', 'privacy-2026-12', 'app_sign_up');
insert into private.account_codes (guest_id, code) values (${uid(who)}, '${NEWCOMER_CODES[who]}');`,
).join('')}
insert into public.orders (id, restaurant_id, user_id, guest_id, channel, subtotal_cents, currency, idempotency_key)
values ${ORDERS.map(
  ({ name, who, theirs }) =>
    `(${uid(name)}, ${uid('restaurant')}, ${uid(who)}, ${theirs ? uid(who) : 'null'}, 'web', 2500, 'CAD', '${tag} ${name}')`,
).join(', ')};
${ORDERS.filter(({ status }) => status === 'served')
  .flatMap(({ name }) =>
    ['accepted', 'preparing', 'ready', 'served'].map(
      (status) => `update public.orders set status = '${status}' where id = ${uid(name)};`,
    ),
  )
  .join('\n')}
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (${uid('browser of fay')}, 'authenticated', 'authenticated', true, '{}', '{}', now(), now());
insert into public.guest_restaurants (guest_id, restaurant_id)
values ${['fay', 'hal', 'ivy'].map((who) => `(${uid(who)}, ${uid('restaurant')})`).join(', ')};
insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
values (${uid('offer')}, ${uid('gus')}, ${uid('restaurant')}, 'RACE55', now() + interval '14 days', '{}');
insert into public.orders (id, restaurant_id, user_id, channel, subtotal_cents, currency, idempotency_key)
values (${uid('fay one')}, ${uid('restaurant')}, ${uid('browser of fay')}, 'web', 2500, 'CAD', '${tag} fay one');
update public.orders set status = 'accepted' where id = ${uid('fay one')};
insert into public.merge_tickets (token_hash, from_user_id, expires_at)
values ('${createHash('sha256').update(TICKET).digest('hex')}', ${uid('browser of fay')}, now() + interval '5 minutes');
commit;`;

const cleanUp = `
begin;
set local abar.allow_append_only_change = 'on';
delete from public.points_ledger where restaurant_id = ${uid('restaurant')};
delete from public.bills where restaurant_id = ${uid('restaurant')};
delete from public.redemption_attempts where restaurant_id = ${uid('restaurant')};
delete from public.rewards where restaurant_id = ${uid('restaurant')};
delete from public.orders where restaurant_id = ${uid('restaurant')};
delete from public.guests where id in (${['guest', ...NEWCOMERS].map(uid).join(', ')});
delete from public.restaurants where id = ${uid('restaurant')};
delete from auth.users where id in (${['guest', 'browser of fay', ...NEWCOMERS].map(uid).join(', ')}, ${SCREENS.map((n) => uid(`tablet ${n}`)).join(', ')});
commit;`;

/**
 * One call as an Orders screen (its number), or as a guest (their name). The transaction stays open a
 * moment after it, so every other call has started before the first one commits. `before` runs ahead
 * of the call, in the same transaction. A guest signed in with a texted code just now, which deleting
 * an account asks for.
 */
const as = (who, call, before = '') => `
begin;
${before}
select set_config('request.jwt.claims', json_build_object('sub', ${uid(typeof who === 'number' ? `tablet ${who}` : who)}, 'role', 'authenticated', 'is_anonymous', ${typeof who === 'number'}, 'amr', json_build_array(json_build_object('method', '${typeof who === 'number' ? 'anonymous' : 'otp'}', 'timestamp', extract(epoch from now())::bigint)))::text, true) \\g /dev/null
set local role authenticated;
select ${call};
select pg_sleep(0.4) \\g /dev/null
commit;`;

const answersOf = async (calls) =>
  (await Promise.all(calls.map((call) => run(as(...call))))).map((text) => JSON.parse(text));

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

  const accept = (order) => `public.set_order_status(${uid(order)}, 'new', 'accepted')`;
  const claim = (order) => `public.claim_order_perks(${uid(order)}, 'web_claim')`;
  /** A guest's welcome gifts, their points, and the lines those came in. */
  const has = (who) =>
    counts(`(select count(*) from public.rewards where guest_id = ${uid(who)}),
      (select coalesce(sum(delta), 0) from public.points_ledger where guest_id = ${uid(who)}),
      (select count(*) from public.points_ledger where guest_id = ${uid(who)})`);
  const allWent = (answers, message) =>
    assert.deepEqual(
      answers.map((answer) => answer.error ?? 'ok'),
      answers.map(() => 'ok'),
      message,
    );

  allWent(
    await answersOf([
      [1, accept('ann one')],
      [2, accept('ann two')],
    ]),
    'the kitchen accepts both orders',
  );
  assert.deepEqual(await has('ann'), [1, 0, 0], 'and they bring one gift');
  console.log('ok: two first orders accepted at once, one welcome gift');

  allWent(
    await answersOf([
      [1, accept('bob one')],
      ['bob', claim('bob one')],
    ]),
    'the order is accepted and claimed',
  );
  assert.deepEqual(await has('bob'), [1, 0, 0], 'and brings one gift');
  console.log('ok: an order accepted while its guest signs up, one welcome gift');

  allWent(
    await answersOf(Array.from({ length: 4 }, () => ['cem', claim('cem one')])),
    'each claim is answered',
  );
  assert.deepEqual(await has('cem'), [1, 250, 1], 'and the order gives everything once');
  console.log('ok: an order claimed four times, one gift and its points once');

  allWent(
    await answersOf([
      ['dee', claim('dee one')],
      [4, `public.add_bill('${NEWCOMER_CODES.dee}', 4000, ${uid('bill of dee')})`],
    ]),
    'the order is claimed and its bill typed',
  );
  const [gifts, given] = await has('dee');
  assert.deepEqual([gifts, given], [1, 400], 'one gift, and points for the bill of $40 only');
  console.log('ok: an order claimed while its bill is typed, no meal counted twice');

  // The screen that accepts has the order in hand first, and asks for the gift while the bill is
  // being written.
  const inHand = `select 1 from public.orders where id = ${uid('eve one')} for update \\g /dev/null
select pg_sleep(0.3) \\g /dev/null`;
  allWent(
    await answersOf([
      [1, accept('eve one'), inHand],
      [5, `public.add_bill('${NEWCOMER_CODES.eve}', 4000, ${uid('bill of eve')})`],
    ]),
    'the order is accepted and the bill typed',
  );
  assert.deepEqual(await has('eve'), [1, 150, 1], 'one gift, and points for what the order left');
  console.log('ok: a bill typed while the order is accepted, neither waits for the other');

  // The screen has fay's bills in hand first, and asks for the gift while fay's order moves over.
  const billsInHand = `select pg_advisory_xact_lock(hashtextextended('bill:' || ${uid('restaurant')} || ${uid('fay')}, 0)) \\g /dev/null
select pg_sleep(0.3) \\g /dev/null`;
  await answersOf([
    ['fay', `public.redeem_merge_ticket('${TICKET}')`],
    [6, `public.add_bill('${NEWCOMER_CODES.fay}', 4000, ${uid('bill of fay')})`, billsInHand],
  ]);
  assert.deepEqual(await has('fay'), [1, 400, 1], 'one gift, and points for the bill of $40 only');
  assert.deepEqual(
    await counts(`(select count(*) from public.orders where guest_id = ${uid('fay')})`),
    [1],
    'and the order is theirs',
  );
  console.log('ok: a bill typed while its guest signs in, neither waits for the other');

  const leave = 'public.delete_my_account()';
  /** What is left of a guest: the profile, the sign-in, rewards, points and visits. */
  const left = (who) =>
    counts(`(select count(*) from public.guests where id = ${uid(who)}),
      (select count(*) from auth.users where id = ${uid(who)}),
      (select count(*) from public.rewards where guest_id = ${uid(who)}),
      (select count(*) from public.points_ledger where guest_id = ${uid(who)}),
      (select count(*) from public.guest_restaurants where guest_id = ${uid(who)})`);
  const NOTHING = [0, 0, 0, 0, 0];
  const billsAt = `(select count(*) from public.bills where restaurant_id = ${uid('restaurant')})`;

  // The screen has the reward in hand first.
  allWent(
    await answersOf([
      [
        7,
        `public.redeem_reward('RACE55')`,
        `select 1 from public.rewards where code = 'RACE55' for update \\g /dev/null
select pg_sleep(0.3) \\g /dev/null`,
      ],
      ['gus', leave],
    ]),
    'the reward is redeemed and the account goes',
  );
  assert.deepEqual(await left('gus'), NOTHING, 'nothing of the guest is left');
  assert.deepEqual(
    await counts(
      `(select count(*) from public.redemption_attempts where code_tried = 'RACE55' and result = 'redeemed' and reward_id is null and restaurant_id = ${uid('restaurant')})`,
    ),
    [1],
    'and the restaurant still sees that something was redeemed',
  );
  const [billsBefore] = await counts(billsAt);
  allWent(
    await answersOf([
      [
        7,
        `public.add_bill('${NEWCOMER_CODES.hal}', 4000, ${uid('bill of hal')})`,
        billsInHand.replace(uid('fay'), uid('hal')),
      ],
      ['hal', leave],
    ]),
    'the bill is typed and the account goes',
  );
  assert.deepEqual(await left('hal'), NOTHING, 'nothing of the guest is left');
  assert.deepEqual(await counts(billsAt), [billsBefore + 1], 'and the restaurant keeps the bill');
  console.log('ok: an account deleted while staff redeem or type a bill, nothing left behind');

  // The other way around: the account has its locks first. The screen's call may fail, as any call
  // about somebody who is gone, but it writes nothing.
  const [gone] = await Promise.all([
    answersOf([['ivy', leave]]),
    new Promise((resolve) => setTimeout(resolve, 200)).then(() =>
      answersOf([
        [8, `public.add_bill('${NEWCOMER_CODES.ivy}', 4000, ${uid('bill of ivy')})`],
      ]).then(
        ([answer]) => assert.equal(answer.ok, false, 'no bill for an account that is gone'),
        (error) => assert.match(String(error), /foreign key/, 'nor a line that points at it'),
      ),
    ),
  ]);
  allWent(gone, 'the account goes');
  assert.deepEqual(await left('ivy'), NOTHING, 'nothing of the guest is left');
  assert.deepEqual(await counts(billsAt), [billsBefore + 1], 'and no bill was made');
  console.log('ok: a bill typed while its account goes, no bill');

  const twice = await Promise.allSettled([1, 2].map(() => answersOf([['jan', leave]])));
  const failed = twice.filter(({ status }) => status === 'rejected');
  assert.equal(failed.length, 1, 'one of the two finds nobody there');
  assert.match(String(failed[0].reason), /Not signed in/, 'and says so');
  assert.deepEqual(await left('jan'), NOTHING, 'the account is gone');
  console.log('ok: an account deleted twice at once, once');
} finally {
  await run(cleanUp);
}
