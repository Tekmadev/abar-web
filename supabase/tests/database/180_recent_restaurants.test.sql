-- Recently opened restaurants: record_restaurant_open() and get_my_recent_restaurants() for any
-- account (anonymous sessions too), the newest 10 kept, opening never joining, diners seeing and
-- removing only their own rows, and redeem_merge_ticket() moving them. Allowed and denied cases
-- as anon, guests, an owner, a stranger, an anonymous session and the service role.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(36);

create temporary table kept (name text primary key, value text not null);
grant select, insert on kept to anon, authenticated, service_role;

-- A paused restaurant (P) and twelve more live ones (L01 to L12) for this file.
insert into public.restaurants (id, slug, name, status, timezone, cuisine, currency)
values (tests.uid('rest_p'), 'test-p', 'Test Kitchen P', 'paused', 'America/Toronto', 'Cafe', 'CAD');

insert into public.restaurants (id, slug, name, status, timezone, cuisine, currency)
select tests.uid('rest_l' || n), 'test-l' || lpad(n::text, 2, '0'),
  'Test Kitchen L' || lpad(n::text, 2, '0'), 'live', 'America/Toronto', 'Cafe', 'CAD'
from generate_series(1, 12) as n;

-- ---------------------------------------------------------------------------------------------
-- Not signed in, or server code: no caller to act for
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.record_restaurant_open('test-a')$$,
  '42501', null, 'anon cannot record an open'
);
select throws_ok(
  $$select * from public.get_my_recent_restaurants()$$,
  '42501', null, 'anon cannot read recent restaurants'
);
select throws_ok(
  $$select * from public.recent_restaurants$$,
  '42501', null, 'anon cannot read the table'
);

select tests.as_service();
select throws_ok(
  $$select public.record_restaurant_open('test-a')$$,
  '42501', null, 'the service role cannot record an open'
);

-- ---------------------------------------------------------------------------------------------
-- Recording opens (guest H, who has none yet)
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');
select is(tests.visible('recent_restaurants'), 0, 'H starts with no recent restaurants');

select lives_ok(
  $$select public.record_restaurant_open('test-b')$$,
  'a guest records opening a restaurant'
);
select results_eq(
  $$select slug from public.get_my_recent_restaurants()$$,
  array['test-b'],
  'it is their recent restaurant'
);

select public.record_restaurant_open('test-a');
select public.record_restaurant_open('test-p');
select results_eq(
  $$select slug from public.get_my_recent_restaurants()$$,
  array['test-p', 'test-a', 'test-b'],
  'newest first, a paused restaurant too'
);
select results_eq(
  $$select name, status::text, logo_path, theme, page_theme from public.get_my_recent_restaurants(1)$$,
  $$values ('Test Kitchen P'::text, 'paused'::text, null::text, null::jsonb, null::jsonb)$$,
  'with the restaurant''s name, status, logo and colors'
);

select public.record_restaurant_open('test-b');
select results_eq(
  $$select slug from public.get_my_recent_restaurants()$$,
  array['test-b', 'test-p', 'test-a'],
  'opening one again moves it to the top'
);
select is(tests.visible('recent_restaurants'), 3, 'without a second row');

select lives_ok(
  $$select public.record_restaurant_open('test-d')$$,
  'opening a draft restaurant is not an error'
);
select lives_ok(
  $$select public.record_restaurant_open('no-such-place')$$,
  'nor is an unknown slug'
);
select lives_ok(
  $$select public.record_restaurant_open(null)$$,
  'nor is no slug'
);
select is(tests.visible('recent_restaurants'), 3, 'but none of them is saved');

-- ---------------------------------------------------------------------------------------------
-- How many come back, and how many are kept
-- ---------------------------------------------------------------------------------------------

select is(
  (select count(*)::int from public.get_my_recent_restaurants(0)), 1,
  'a limit below 1 gives one'
);
select is(
  (select count(*)::int from public.get_my_recent_restaurants(null)), 3,
  'no limit gives the default of three'
);

select lives_ok(
  $$select public.record_restaurant_open('test-l' || lpad(n::text, 2, '0'))
    from generate_series(1, 12) as n$$,
  'H opens twelve more restaurants'
);
select is(tests.visible('recent_restaurants'), 10, 'only the newest 10 are kept');
select results_eq(
  $$select slug from public.get_my_recent_restaurants(50)$$,
  array[
    'test-l12', 'test-l11', 'test-l10', 'test-l09', 'test-l08', 'test-l07', 'test-l06',
    'test-l05', 'test-l04', 'test-l03'
  ],
  'a limit above 10 gives all 10, newest first'
);

-- ---------------------------------------------------------------------------------------------
-- Opening is not joining
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select count(*)::int from public.guest_restaurants
   where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_p')),
  0, 'opening a restaurant does not join it'
);

-- ---------------------------------------------------------------------------------------------
-- Who sees and changes what
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(tests.visible('recent_restaurants'), 1, 'G sees only their own row');

select tests.authenticate_as('owner_a');
select is(tests.visible('recent_restaurants'), 0, 'a restaurant''s owner never sees who opened it');

select tests.authenticate_as('stranger');
select is(
  (select count(*)::int from public.get_my_recent_restaurants()), 0,
  'a signed-in stranger has none'
);

select tests.authenticate_as('guest_g');
select is(
  tests.rows(format(
    'delete from public.recent_restaurants where user_id = %L', tests.uid('guest_h')
  )),
  0, 'a diner cannot remove someone else''s rows'
);
select throws_ok(
  format(
    'insert into public.recent_restaurants (user_id, restaurant_id) values (%L, %L)',
    tests.uid('guest_g'), tests.uid('rest_b')
  ),
  '42501', null, 'diners cannot add rows directly'
);
select throws_ok(
  $$update public.recent_restaurants set last_opened_at = now()$$,
  '42501', null, 'nor change them'
);
select is(
  tests.rows('delete from public.recent_restaurants'), 1,
  'a diner removes their own'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.recent_restaurants where user_id = tests.uid('guest_h')),
  10, 'H''s rows are still there'
);

-- ---------------------------------------------------------------------------------------------
-- An anonymous session, then the merge into a phone account
-- ---------------------------------------------------------------------------------------------

-- G opens B, the anonymous session opens A, P and B, then G opens P.
select tests.authenticate_as('guest_g');
select public.record_restaurant_open('test-b');

select tests.authenticate_as_anonymous('anon_x');
select lives_ok(
  $$select public.record_restaurant_open(s) from unnest(array['test-a', 'test-p', 'test-b']) as s$$,
  'an anonymous session records opens too'
);
select results_eq(
  $$select slug from public.get_my_recent_restaurants()$$,
  array['test-b', 'test-p', 'test-a'],
  'and reads them'
);
insert into kept values ('ticket', public.create_merge_ticket());

select tests.authenticate_as('guest_g');
select public.record_restaurant_open('test-p');

select tests.as_postgres();
select is(
  (select count(*)::int from public.guests where user_id = tests.uid('anon_x')),
  0, 'opening restaurants gave the anonymous session no guest profile'
);

select tests.authenticate_as('guest_g');
select lives_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket'))$$,
  'G redeems the anonymous session''s merge ticket'
);
-- Only the later time of each restaurant gives this order: P from G, B from the session, then A.
select results_eq(
  $$select slug from public.get_my_recent_restaurants(10)$$,
  array['test-p', 'test-b', 'test-a'],
  'the merge moves them, keeping the later time of each'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.recent_restaurants where user_id = tests.uid('anon_x')),
  0, 'none stay on the anonymous session'
);

-- ---------------------------------------------------------------------------------------------
-- A restaurant diners can no longer see drops out
-- ---------------------------------------------------------------------------------------------

update public.restaurants set status = 'draft' where id = tests.uid('rest_p');

select tests.authenticate_as('guest_g');
select results_eq(
  $$select slug from public.get_my_recent_restaurants()$$,
  array['test-b', 'test-a'],
  'a restaurant back in draft is left out'
);

select tests.as_postgres();

select * from finish();
rollback;
