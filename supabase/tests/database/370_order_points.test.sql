-- Points for an order placed before signing up: its page offers them, claim_order_perks() gives
-- them, and a bill typed on the same visit never counts the meal again, whichever comes first.
-- (Both at the same moment: scripts/redeem-race.mjs, which needs two connections. The welcome gift of
-- a first order: 130_welcome_claim.test.sql.)
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(69);

-- Nora has a confirmed phone and has not signed up. The tablet is A's Orders screen, unlocked.
insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values (tests.uid('nora'), 'authenticated', 'authenticated', '14165550160', now(), '{}', '{}', now(), now());
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
values (tests.uid('tablet'), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}', '{}', now(), now());
insert into public.devices (id, restaurant_id, label, auth_user_id)
values (tests.uid('screen'), tests.uid('rest_a'), 'Counter', tests.uid('tablet'));
insert into private.staff_unlocks (device_id, staff_id, expires_at)
values (tests.uid('screen'), tests.uid('staff_a'), now() + interval '5 minutes');
insert into private.account_codes (guest_id, code) values
  (tests.uid('guest_g'), 'GGGG2222'),
  (tests.uid('guest_h'), 'HHHH2222');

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
  select gr.points_balance
  from public.guest_restaurants gr
  join public.guests g on g.id = gr.guest_id
  where g.user_id = tests.uid(p_guest) and gr.restaurant_id = tests.uid(p_restaurant)
$$;

-- An order nobody has an account for yet, though this account placed it.
create function tests.place(p_name text, p_user text, p_restaurant text, p_cents int, p_ago interval default '0')
returns void
language sql
security definer
as $$
  insert into public.orders (id, restaurant_id, user_id, channel, subtotal_cents, currency,
    idempotency_key, created_at)
  values (tests.uid(p_name), tests.uid(p_restaurant), tests.uid(p_user), 'web', p_cents, 'CAD',
    'idem-' || p_name, now() - p_ago)
$$;

create function tests.serve(p_name text)
returns void
language plpgsql
security definer
as $$
begin
  update public.orders set status = 'accepted' where id = tests.uid(p_name);
  update public.orders set status = 'preparing' where id = tests.uid(p_name);
  update public.orders set status = 'ready' where id = tests.uid(p_name);
  update public.orders set status = 'served' where id = tests.uid(p_name);
end;
$$;

-- The ledger's lines for an order, oldest first: 'order 245'.
create function tests.lines(p_name text)
returns text[]
language sql
security definer
as $$
  select array_agg(l.reason || ' ' || l.delta order by l.seq)
  from public.points_ledger l where l.order_id = tests.uid(p_name)
$$;

-- The points part of what an order's page and a claim answer.
create function tests.points(p_name text)
returns jsonb
language sql
as $$ select nullif(public.get_my_order_perks(tests.uid(p_name)) -> 'points', 'null') $$;

create function tests.needs(p_name text)
returns text
language sql
as $$ select public.get_my_order_perks(tests.uid(p_name)) ->> 'needs' $$;

create function tests.claim(p_name text)
returns jsonb
language sql
as $$
  select case
    when a.answer ? 'perks' then (a.answer - 'perks') || jsonb_build_object('points', a.answer #> '{perks,points}')
    else a.answer
  end
  from (select public.claim_order_perks(tests.uid(p_name), 'web_claim') as answer) a
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may ask
-- ---------------------------------------------------------------------------------------------

select tests.place('first', 'anon_x', 'rest_a', 2459);
select tests.as_anon();
select throws_ok($$ select tests.points('first') $$, '42501', null, 'nobody signed out reads an order''s points');
select throws_ok($$ select tests.claim('first') $$, '42501', null, 'or claims them');
select tests.as_service();
select throws_ok($$ select tests.points('first') $$, '42501', null, 'nor does the service role read them');
select throws_ok($$ select tests.claim('first') $$, '42501', null, 'or claim them');
select tests.authenticate_as('guest_h');
select throws_ok('select * from private.billed_before', '42501', null, 'nobody reads what a bill counted before');
select is(tests.points('first'), null, 'a guest reads nothing about someone else''s order');
select is(
  tests.claim('first'), '{"ok":false,"error":"unavailable"}'::jsonb, 'and gets nothing for it'
);
select is(tests.points(null), null, 'no order, no points');
select is(tests.claim(null) ->> 'error', 'unavailable', 'and nothing to claim');

-- ---------------------------------------------------------------------------------------------
-- The offer, and signing up for it
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select is(
  tests.points('first'),
  '{"state":"offered","points":245,"points_balance":0,"reward":null}'::jsonb,
  'an order without an account offers its points to whoever placed it'
);
select throws_ok($$ select tests.claim('first') $$, '42501', null, 'an anonymous session cannot claim them');
select tests.as_postgres();
insert into public.offers (restaurant_id, kind, title, reward_description, points_price, active) values
  (tests.uid('rest_a'), 'custom', 'Dinner for two', '', 5000, true),
  (tests.uid('rest_a'), 'custom', 'Free coffee', '', 500, true),
  (tests.uid('rest_a'), 'custom', 'Free cookie', '', 200, false),
  (tests.uid('rest_b'), 'custom', 'Free tea', '', 100, true);
select tests.authenticate_as_anonymous('anon_x');
select is(
  tests.points('first') -> 'reward', '{"title":"Free coffee","points_price":500}'::jsonb,
  'with the reward on offer here that costs the least'
);
insert into answers values ('ticket', to_jsonb(public.create_merge_ticket()));

select tests.authenticate_as('nora');
select public.redeem_merge_ticket(tests.answer('ticket', '{}'));
select is(tests.points('first') ->> 'state', 'offered', 'signing in does not take them by itself');
select is(tests.needs('first'), 'sign_up', 'and the page knows sign-up is not finished');
select is(
  tests.claim('first'), '{"ok":false,"error":"sign_up_needed"}'::jsonb, 'which it has to be'
);
select public.complete_sign_up('Nora', null, 'terms-2026-12', 'privacy-2026-12', 'web_sign_up');
select is(tests.needs('first'), 'email', 'without an email the gift still waits, not the points');
insert into answers values ('claimed', tests.claim('first'));
select is(
  (select answer from answers where name = 'claimed'),
  '{"ok":true,"points":{"state":"coming","points":245,"points_balance":0,
    "reward":{"title":"Free coffee","points_price":500}}}'::jsonb,
  'an order still being made gives its points when it is served'
);
select is(tests.points('first') ->> 'state', 'coming', 'as its page says');
select is(tests.balance('nora', 'rest_a'), null, 'and until then none');
select tests.serve('first');
select is(tests.points('first') ->> 'state', 'given', 'served, they are given');
select is(tests.points('first') ->> 'points', '245', 'all of them');
select is(tests.balance('nora', 'rest_a'), 245, 'and the guest has them');
select is(tests.claim('first') #>> '{points,state}', 'given', 'claiming again answers the same');
select is(tests.lines('first'), array['order 245'], 'and gives nothing more');

-- Served before anyone signed up.
select tests.place('dessert', 'nora', 'rest_b', 900);
select tests.serve('dessert');
select is(tests.lines('dessert'), null, 'an order without an account gives nobody points');
select is(tests.points('dessert') ->> 'state', 'offered', 'but still offers them once served');
select is(
  tests.claim('dessert') -> 'points',
  '{"state":"given","points":90,"points_balance":90,
    "reward":{"title":"Free tea","points_price":100}}'::jsonb, 'and then gives them at once'
);
select is(tests.balance('nora', 'rest_b'), 90, 'at a restaurant that is new to the guest');
select tests.as_postgres();
select is(
  (select gr.visit_count from public.guest_restaurants gr join public.guests g on g.id = gr.guest_id
   where g.user_id = tests.uid('nora') and gr.restaurant_id = tests.uid('rest_b')),
  1, 'with the visit'
);
select is(
  (select count(*)::int from public.consents c join public.guests g on g.id = c.guest_id
   where g.user_id = tests.uid('nora')),
  0,
  'and no yes to offers'
);

-- ---------------------------------------------------------------------------------------------
-- A bill typed after the points
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');
select tests.place('hari 1', 'guest_h', 'rest_a', 2450);
select tests.serve('hari 1');
select is(tests.claim('hari 1') #>> '{points,state}', 'given', 'Hari claims the points of a served order');
select tests.authenticate_as_anonymous('tablet');
select is(public.find_guest('HHHH2222') ->> 'order_cents', '2450', 'the counter then knows about the order');
select is(
  public.add_bill('HHHH2222', 2450, gen_random_uuid()) ->> 'error', 'no_points',
  'and the same meal typed as a bill gives nothing more'
);
select is(
  public.add_bill('HHHH2222', 3450, tests.uid('hari bill')) #>> '{bill,points}', '100',
  'only what else is on the bill does'
);
select is(tests.balance('guest_h', 'rest_a'), 10 + 245 + 100, 'so the evening counts once');

-- ---------------------------------------------------------------------------------------------
-- A bill typed before
-- ---------------------------------------------------------------------------------------------

-- Gita orders on the web without her account, and shows her account's code when she pays.
select tests.place('gita 1', 'guest_g', 'rest_a', 2450, '50 minutes');
select tests.place('gita 2', 'guest_g', 'rest_a', 3000, '20 minutes');
select tests.serve('gita 1');
insert into answers values ('bill', public.add_bill('GGGG2222', 6450, tests.uid('gita bill')));
select is(tests.answer('bill', '{bill,order_cents}'), '2000', 'only the order on her account comes off the bill');
select is(tests.answer('bill', '{bill,points}'), '445', 'so it gives points for the others too');
select tests.authenticate_as('guest_g');
select is(tests.points('gita 1') ->> 'state', 'offered', 'the order''s page cannot know yet');
select is(
  tests.claim('gita 1'),
  '{"ok":true,"points":{"state":"billed","points":0,"points_balance":455,
    "reward":{"title":"Free coffee","points_price":500}}}'::jsonb,
  'claiming it says that the bill gave them'
);
select is(tests.points('gita 1') ->> 'state', 'billed', 'as the page does from then on');
select is(tests.balance('guest_g', 'rest_a'), 10 + 445, 'and gives nothing');
select is(
  (tests.claim('gita 2') -> 'points') - 'reward',
  '{"state":"coming","points":100,"points_balance":455}'::jsonb,
  'a second order gives points for what was left of it after the bill'
);
select tests.serve('gita 2');
select is(tests.lines('gita 2'), array['order 100'], 'when it is served');
select is(tests.balance('guest_g', 'rest_a'), 10 + 445 + 100, 'so nothing counts twice');
select tests.authenticate_as_anonymous('tablet');
select is(
  public.find_guest('GGGG2222') ->> 'order_cents', '1000',
  'the next bill takes off only what no bill counted'
);

-- The bill was wrong: taken back, each order gives its own points.
select is(
  public.undo_bill(tests.answer('bill', '{bill,id}')::uuid) ->> 'ok', 'true', 'the bill is taken back'
);
select is(tests.lines('gita 1'), array['order 245'], 'the first order then gives its points');
select is(tests.lines('gita 2'), array['order 100', 'adjustment 200'], 'and the second one the rest');
select is(tests.balance('guest_g', 'rest_a'), 10 + 545, 'which is what the two orders are worth');
select is(
  public.find_guest('GGGG2222') ->> 'order_cents', '7450', 'and all three come off the next bill'
);
select tests.authenticate_as('guest_g');
select is(tests.points('gita 2') ->> 'points', '300', 'the page adds them up');

-- A bill from before the order, or taken back, or another guest's, says nothing about it.
select tests.as_postgres();
insert into public.bills (restaurant_id, guest_id, staff_id, request_id, amount_cents, currency, points, created_at)
values (tests.uid('rest_b'), tests.uid('guest_h'), tests.uid('staff_b'), gen_random_uuid(), 9000, 'CAD', 900,
  now() - interval '30 minutes');
select tests.place('hari late', 'guest_h', 'rest_b', 1000, '10 minutes');
select tests.place('hari early', 'guest_h', 'rest_b', 1000, '5 hours');
select tests.authenticate_as('guest_h');
select is(
  tests.claim('hari late') #>> '{points,points}', '100', 'a bill typed before the order was not for it'
);
select is(
  tests.claim('hari early') #>> '{points,points}', '100', 'nor one typed on the next visit'
);

-- ---------------------------------------------------------------------------------------------
-- Signing in to an account that knows the restaurant
-- ---------------------------------------------------------------------------------------------

select tests.place('member', 'anon_y', 'rest_a', 1500, '1 hour');
select tests.place('old', 'anon_y', 'rest_a', 1500, '13 hours');
select tests.place('elsewhere', 'anon_y', 'rest_b', 1500, '1 hour');
select tests.serve('member');
select tests.serve('old');
select tests.serve('elsewhere');
select tests.authenticate_as_anonymous('anon_y');
select is(tests.points('member') ->> 'state', 'offered', 'a recent order offers its points');
select is(tests.points('old'), null, 'one from more than twelve hours ago does not');
insert into answers values ('ticket_y', to_jsonb(public.create_merge_ticket()));
select tests.authenticate_as('guest_g');
insert into answers values ('merged', public.redeem_merge_ticket(tests.answer('ticket_y', '{}')));
select is(tests.answer('merged', '{orders_moved}'), '3', 'the orders move to the account');
select is(tests.points('member') ->> 'state', 'given', 'where the guest is known, a recent one gives its points');
select is(tests.lines('member'), array['order 150'], 'once');
select is(tests.lines('old'), null, 'an old one gives none');
select is(tests.points('old'), null, 'and its page says nothing');
select is(tests.points('elsewhere') ->> 'state', 'offered', 'at another restaurant the guest still decides');
select is(tests.balance('guest_g', 'rest_b'), null, 'and is not known there before');

-- ---------------------------------------------------------------------------------------------
-- Nothing to offer
-- ---------------------------------------------------------------------------------------------

select tests.place('cancelled', 'guest_h', 'rest_a', 1500);
select tests.place('too old', 'guest_h', 'rest_a', 1500, '13 hours');
select tests.place('free', 'guest_h', 'rest_a', 0);
select tests.place('small', 'guest_h', 'rest_a', 9);
select tests.place('open', 'guest_h', 'rest_a', 1500);
select tests.as_postgres();
update public.orders set status = 'cancelled' where id = tests.uid('cancelled');
select tests.authenticate_as('guest_h');
select is(
  (select array_agg(tests.points(o) order by o) from unnest(array['cancelled', 'too old', 'free', 'small']) o),
  array[null, null, null, null]::jsonb[], 'an order that gives no points offers none'
);
select is(
  (select array_agg(distinct tests.claim(o) ->> 'error') from unnest(array['cancelled', 'too old', 'free', 'small']) o),
  array['unavailable'], 'nor does claiming give any'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.orders
   where id in (tests.uid('cancelled'), tests.uid('too old'), tests.uid('free'), tests.uid('small')) and guest_id is not null),
  0, 'and the orders stay as they were'
);
update public.restaurants set settings = settings || '{"centsPerPoint":0}' where id = tests.uid('rest_a');
select tests.authenticate_as('guest_h');
select is(tests.points('open'), null, 'a restaurant that gives no points offers none');
select tests.as_postgres();
update public.restaurants set settings = settings || '{"centsPerPoint":50}' where id = tests.uid('rest_a');
select tests.authenticate_as('guest_h');
select is(tests.points('open') ->> 'points', '30', 'one with its own rate offers that');
select tests.as_postgres();
insert into private.feature_switches (feature, enabled) values ('loyalty_points', false)
  on conflict (feature) do update set enabled = false;
select tests.authenticate_as('guest_h');
select is(tests.points('open'), null, 'and nobody does while points are switched off');
select is(tests.claim('open') ->> 'error', 'unavailable', 'or gives any');

select * from finish();
rollback;
