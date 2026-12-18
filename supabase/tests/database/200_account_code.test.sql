-- W7: a guest shows their account code, staff scan it on an unlocked Orders screen and type the
-- bill, and the guest earns points for what they spent: once per bill, and never twice for what
-- they ordered through Abar. (Two screens typing one guest's bill at the same moment:
-- scripts/redeem-race.mjs, which needs two connections.)
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(83);

insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
select tests.uid(t), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}', '{}',
  now(), now()
from unnest(array['tablet_1', 'tablet_2', 'tablet_b']) t;

insert into public.devices (id, restaurant_id, label, auth_user_id) values
  (tests.uid('screen_1'), tests.uid('rest_a'), 'Counter', tests.uid('tablet_1')),
  (tests.uid('screen_2'), tests.uid('rest_a'), 'Bar', tests.uid('tablet_2')),
  (tests.uid('screen_b'), tests.uid('rest_b'), 'Counter', tests.uid('tablet_b'));

create temp table answers (name text primary key, answer jsonb);
grant all on answers to anon, authenticated;

create function tests.answer(p_name text, p_path text)
returns text
language sql
as $$ select answer #>> p_path::text[] from answers where name = p_name $$;

create function tests.balance(p_guest text, p_restaurant text)
returns int
language sql
security definer
as $$
  select points_balance from public.guest_restaurants
  where guest_id = tests.uid(p_guest) and restaurant_id = tests.uid(p_restaurant)
$$;

-- ---------------------------------------------------------------------------------------------
-- The account code
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
insert into answers values ('code_g', to_jsonb(public.get_my_account_code()));
select ok(
  tests.answer('code_g', '{}') ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$',
  'a guest has a code of eight characters that are hard to confuse'
);
select is(public.get_my_account_code(), tests.answer('code_g', '{}'), 'and it stays the same');
select tests.authenticate_as('guest_h');
insert into answers values ('code_h', to_jsonb(public.get_my_account_code()));
select isnt(tests.answer('code_h', '{}'), tests.answer('code_g', '{}'), 'another guest has another');
select tests.authenticate_as('stranger');
select is(public.get_my_account_code(), null, 'an account without a guest profile has none');
select tests.authenticate_as_anonymous('tablet_1');
select is(public.get_my_account_code(), null, 'nor does an anonymous session');
select tests.as_anon();
select throws_ok('select public.get_my_account_code()', '42501', null, 'nor someone signed out');
select tests.authenticate_as('guest_g');
select throws_ok('select * from private.account_codes', '42501', null, 'nobody reads the codes');
select throws_ok('select * from private.bill_orders', '42501', null, 'nor which orders a bill covers');

-- ---------------------------------------------------------------------------------------------
-- What an amount earns
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select array_agg(private.cents_per_point(s) order by i)
   from unnest(array['{}', '{"centsPerPoint":5}', '{"centsPerPoint":0}', '{"centsPerPoint":100000}',
     '{"centsPerPoint":100001}', '{"centsPerPoint":-5}', '{"centsPerPoint":2.5}', '{"centsPerPoint":"5"}',
     '{"centsPerPoint":null}']::jsonb[]) with ordinality t (s, i)),
  array[10, 5, 0, 100000, 10, 10, 10, 10, 10],
  'a point costs ten cents unless the restaurant says something else that makes sense'
);
select is(private.points_for_spend('{}', 6499), 649, 'part of a point is not given');
select is(private.points_for_spend('{"centsPerPoint":0}', 6499), 0, 'a restaurant can give none');
select is(private.points_for_spend('{}', -100), 0, 'and nothing is earned for less than nothing');

-- ---------------------------------------------------------------------------------------------
-- Only on an unlocked Orders screen
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(public.add_staff(tests.uid('rest_a'), 'Ana', '4827') ->> 'ok', 'true', 'Ana gets a PIN at A');
select is(public.find_guest(tests.answer('code_g', '{}')) ->> 'error', 'signed_out', 'an owner is not a screen');
select tests.authenticate_as('owner_b');
select is(public.add_staff(tests.uid('rest_b'), 'Bo', '5091') ->> 'ok', 'true', 'Bo gets one at B');
select tests.authenticate_as('guest_g');
select is(
  public.add_bill(tests.answer('code_g', '{}'), 100000, gen_random_uuid()) ->> 'error',
  'signed_out', 'a guest cannot give themselves points'
);
select is(public.undo_bill(gen_random_uuid()) ->> 'error', 'signed_out', 'nor take any back');
select tests.as_anon();
select throws_ok($$ select public.find_guest('ABCDEFGH') $$, '42501', null, 'nobody signed out looks a guest up');
select throws_ok($$ select public.add_bill('ABCDEFGH', 100, gen_random_uuid()) $$, '42501', null, 'or types a bill');
select throws_ok($$ select public.undo_bill(gen_random_uuid()) $$, '42501', null, 'or takes one back');
select tests.as_service();
select throws_ok($$ select public.add_bill('ABCDEFGH', 100, gen_random_uuid()) $$, '42501', null, 'nor does the service role');

select tests.authenticate_as_anonymous('tablet_1');
select is(public.find_guest(tests.answer('code_g', '{}')) ->> 'error', 'locked', 'a locked screen finds nobody');
select is(
  public.add_bill(tests.answer('code_g', '{}'), 5000, gen_random_uuid()) ->> 'error', 'locked',
  'and gives nothing'
);
select is(public.undo_bill(gen_random_uuid()) ->> 'error', 'locked', 'and takes nothing back');
select is(public.get_redeem_screen() ->> 'cents_per_point', '10', 'the screen knows what a point costs');
select is(public.unlock_redeem('4827') ->> 'ok', 'true', 'Ana unlocks the counter''s screen');

-- ---------------------------------------------------------------------------------------------
-- Looking a guest up
-- ---------------------------------------------------------------------------------------------

insert into answers values ('find_g', public.find_guest(tests.answer('code_g', '{}')));
select is(tests.answer('find_g', '{ok}'), 'true', 'a scanned code finds its guest');
select is(tests.answer('find_g', '{guest,first_name}'), 'Gita', 'by first name');
select is(
  (select array_agg(k order by k) from answers, jsonb_object_keys(answer -> 'guest') k where name = 'find_g'),
  array['first_name', 'joined_at', 'points_balance', 'visit_number'],
  'and tells staff nothing else about them'
);
select is(tests.answer('find_g', '{guest,points_balance}')::int, tests.balance('guest_g', 'rest_a'), 'with their points here');
select is(tests.answer('find_g', '{order_cents}'), '2000', 'and what they ordered through Abar on this visit');
select is(tests.answer('find_g', '{recent_bill}'), null, 'a bill from another day is not in the way');
select is(
  public.find_guest(lower(left(tests.answer('code_g', '{}'), 4) || '-' || right(tests.answer('code_g', '{}'), 4))) #>> '{guest,first_name}',
  'Gita', 'a code read out and typed works too'
);
select is(public.find_guest('ABCDEFGH') ->> 'error', 'not_found', 'an unknown code is refused');
select is(public.find_guest(null) ->> 'error', 'not_found', 'and no code');

-- ---------------------------------------------------------------------------------------------
-- A bill
-- ---------------------------------------------------------------------------------------------

select is(
  public.add_bill(tests.answer('code_g', '{}'), 0, gen_random_uuid()) ->> 'error', 'invalid_amount',
  'a bill is more than nothing'
);
select is(public.add_bill(tests.answer('code_g', '{}'), -5000, gen_random_uuid()) ->> 'error', 'invalid_amount', 'never negative');
select is(public.add_bill(tests.answer('code_g', '{}'), null, gen_random_uuid()) ->> 'error', 'invalid_amount', 'never missing');
select is(public.add_bill(tests.answer('code_g', '{}'), 500001, gen_random_uuid()) ->> 'error', 'invalid_amount', 'and at most $5,000');
select is(
  public.add_bill(tests.answer('code_g', '{}'), 2000, gen_random_uuid()) ->> 'error', 'no_points',
  'a bill with nothing on it but Abar orders gives nothing more'
);
select throws_ok(
  format('select public.add_bill(%L, 5000, null)', tests.answer('code_g', '{}')), '22023', null,
  'a bill needs its request id'
);

select tests.as_postgres();
insert into answers values ('before_g', to_jsonb(tests.balance('guest_g', 'rest_a')));
select tests.authenticate_as_anonymous('tablet_1');
insert into answers values ('bill_g', public.add_bill(tests.answer('code_g', '{}'), 6495, tests.uid('request_1')));
select is(tests.answer('bill_g', '{ok}'), 'true', 'a bill of $64.95 is taken');
select is(tests.answer('bill_g', '{bill,order_cents}'), '2000', 'the $20 ordered through Abar comes off');
select is(tests.answer('bill_g', '{bill,points}'), '449', 'and the rest earns ten points a dollar');
select is(
  tests.answer('bill_g', '{bill,points_balance}')::int, tests.answer('before_g', '{}')::int + 449,
  'which the guest has right away'
);
select is(
  public.add_bill(tests.answer('code_g', '{}'), 6495, tests.uid('request_1')),
  (select answer from answers where name = 'bill_g'),
  'sending it again gives the same answer'
);
select is(tests.balance('guest_g', 'rest_a'), tests.answer('before_g', '{}')::int + 449, 'and no more points');
select throws_ok(
  format('select public.add_bill(%L, 6495, tests.uid(''request_1''))', tests.answer('code_h', '{}')),
  '22023', null, 'a request id is not used for another guest'
);

select tests.as_postgres();
select is(
  (select row(reason::text, delta, bill_id = (tests.answer('bill_g', '{bill,id}'))::uuid)::text
   from public.points_ledger where guest_id = tests.uid('guest_g') order by seq desc limit 1),
  row('bill', 449, true)::text, 'the ledger says which bill'
);
select is(
  (select row(s.display_name, d.label, b.amount_cents, b.currency)::text
   from public.bills b join public.staff s on s.id = b.staff_id join public.devices d on d.id = b.device_id
   where b.request_id = tests.uid('request_1')),
  row('Ana', 'Counter', 6495, 'CAD')::text, 'and the bill who typed it, and where'
);

-- The order served afterwards still earns its own points, and is not taken off a second time.
update public.orders set status = 'accepted' where id = tests.uid('order_g_a');
update public.orders set status = 'preparing' where id = tests.uid('order_g_a');
update public.orders set status = 'ready' where id = tests.uid('order_g_a');
update public.orders set status = 'served' where id = tests.uid('order_g_a');
select is(tests.balance('guest_g', 'rest_a'), tests.answer('before_g', '{}')::int + 649, 'the Abar order earns its own 200 when served');

select tests.authenticate_as_anonymous('tablet_2');
select is(public.unlock_redeem('4827') ->> 'ok', 'true', 'Ana unlocks the bar''s screen');
insert into answers values ('again', public.find_guest(tests.answer('code_g', '{}')));
select is(tests.answer('again', '{recent_bill,amount_cents}'), '6495', 'another screen sees this visit has a bill');
select is(tests.answer('again', '{recent_bill,staff_name}'), 'Ana', 'and who typed it');
select is(tests.answer('again', '{order_cents}'), '0', 'and that the Abar order is on it');
insert into answers values ('confirm', public.add_bill(tests.answer('code_g', '{}'), 6495, tests.uid('request_2')));
select is(tests.answer('confirm', '{error}'), 'confirm_again', 'so a second bill has to be meant');
select is(tests.answer('confirm', '{recent_bill,points}'), '449', 'and the answer says which is there');
insert into answers values ('second', public.add_bill(tests.answer('code_g', '{}'), 1200, tests.uid('request_2'), true));
select is(tests.answer('second', '{bill,points}'), '120', 'a second bill on purpose earns in full');

-- ---------------------------------------------------------------------------------------------
-- Someone new here
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_b');
select is(public.unlock_redeem('5091') ->> 'ok', 'true', 'Bo unlocks B''s screen');
insert into answers values ('new_g', public.find_guest(tests.answer('code_g', '{}')));
select is(tests.answer('new_g', '{guest,joined_at}'), null, 'the same code works at a restaurant the guest is new to');
select is(tests.answer('new_g', '{guest,visit_number}'), '1', 'on their first visit');
select is(tests.answer('new_g', '{order_cents}'), '0', 'where another restaurant''s order counts for nothing');
select is(tests.balance('guest_g', 'rest_b'), null, 'and looking does not make them a guest there');
insert into answers values ('bill_b', public.add_bill(tests.answer('code_g', '{}'), 1000, gen_random_uuid()));
select is(tests.answer('bill_b', '{bill,points_balance}'), '100', 'a first bill does, with its points');
select tests.as_postgres();
select is(
  (select visit_count from public.guest_restaurants
   where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_b')),
  1, 'and counts the visit'
);
select is(
  (select count(*)::int from public.consents
   where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_b')),
  0, 'but says yes to no offers'
);

-- ---------------------------------------------------------------------------------------------
-- Taking a bill back
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_b');
select is(
  public.undo_bill(tests.answer('bill_g', '{bill,id}')::uuid) ->> 'error', 'not_found',
  'another restaurant cannot take a bill back'
);
select tests.authenticate_as_anonymous('tablet_2');
insert into answers values ('undo', public.undo_bill(tests.answer('bill_g', '{bill,id}')::uuid));
select is(tests.answer('undo', '{bill,undone}'), 'true', 'any screen of the restaurant can');
select is(tests.answer('undo', '{bill,points_balance}')::int, tests.answer('before_g', '{}')::int + 200 + 120, 'and only its points go');
select is(public.undo_bill(tests.answer('bill_g', '{bill,id}')::uuid) ->> 'ok', 'true', 'twice is the same as once');
select is(tests.balance('guest_g', 'rest_a'), tests.answer('before_g', '{}')::int + 320, 'and takes nothing more');
select is(public.find_guest(tests.answer('code_g', '{}')) ->> 'order_cents', '2000', 'the Abar order comes off the next bill again');

select tests.as_postgres();
update public.bills set created_at = now() - interval '11 minutes' where request_id = tests.uid('request_2');
select tests.authenticate_as_anonymous('tablet_2');
select is(public.undo_bill(tests.answer('second', '{bill,id}')::uuid) ->> 'error', 'too_late', 'after ten minutes it stays');
select tests.as_postgres();
update public.bills set created_at = now() where request_id = tests.uid('request_2');
insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
values (tests.uid('guest_g'), tests.uid('rest_a'), 100 - tests.balance('guest_g', 'rest_a'), 'redeem');
select tests.authenticate_as_anonymous('tablet_2');
select is(public.undo_bill(tests.answer('second', '{bill,id}')::uuid) ->> 'error', 'spent', 'nor once the points are spent');

-- ---------------------------------------------------------------------------------------------
-- Restaurants that give no points, wrong codes, and what owners see
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.restaurants set settings = settings || '{"centsPerPoint":0}' where id = tests.uid('rest_b');
select tests.authenticate_as_anonymous('tablet_b');
select is(public.get_redeem_screen() ->> 'cents_per_point', null, 'a screen knows when its restaurant gives no points');
select is(public.add_bill(tests.answer('code_h', '{}'), 5000, gen_random_uuid()) ->> 'error', 'no_points', 'and then gives none');

select public.find_guest('ZZZZZZZ' || d) from unnest(array['2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B']) d;
select is(public.find_guest(tests.answer('code_g', '{}')) ->> 'error', 'rate_limited', 'ten unknown codes make a screen wait');
select is(public.add_bill(tests.answer('code_g', '{}'), 5000, gen_random_uuid()) ->> 'error', 'rate_limited', 'for bills too');
select is(public.check_reward('ABCDEF') ->> 'error', 'rate_limited', 'and for rewards');

select tests.authenticate_as('owner_a');
insert into answers values ('page', public.get_staff(tests.uid('rest_a')));
select is(
  (select array_agg(i ->> 'result' order by i ->> 'result') from answers, jsonb_array_elements(answer -> 'activity') i
   where name = 'page' and i ->> 'result' like 'points%'),
  array['points', 'points', 'points_undone'], 'owners see every bill, also one taken back'
);
select is(
  (select row(i ->> 'staff_name', i ->> 'guest_first_name', i ->> 'amount_cents', i ->> 'points')::text
   from answers, jsonb_array_elements(answer -> 'activity') i where name = 'page' and i ->> 'result' = 'points_undone'),
  row('Ana', 'Gita', '6495', '449')::text, 'with who gave what to whom'
);

-- ---------------------------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
insert into answers values ('join_own', to_jsonb(private.can_join_topic('points:' || tests.uid('guest_g'))));
insert into answers values ('join_other', to_jsonb(private.can_join_topic('points:' || tests.uid('guest_h'))));
select is(tests.answer('join_own', '{}'), 'true', 'a guest hears about their own points');
select is(tests.answer('join_other', '{}'), 'false', 'and never about someone else''s');

select * from finish();
rollback;
