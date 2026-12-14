-- App scan and Home: turning a table QR code into its restaurant and table (with the scan
-- counted), the signed-in diner's restaurants for Home, and the public media bucket. Allowed and
-- denied cases as anon, an anonymous session, guests, a member and a stranger.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(40);

-- More codes for this file: a counter code at A, a counter code at the draft restaurant D, and a
-- second table at A whose code is turned off with the table.
insert into public.qr_codes (code, restaurant_id, kind) values
  ('TESTQRA3', tests.uid('rest_a'), 'counter'),
  ('TESTQRD2', tests.uid('rest_d'), 'counter');

insert into public.dining_tables (id, restaurant_id, label, active)
values (tests.uid('table_a_old'), tests.uid('rest_a'), 'Patio 1', false);

insert into public.qr_codes (code, restaurant_id, table_id, kind)
values ('TESTQRA4', tests.uid('rest_a'), tests.uid('table_a_old'), 'table');

-- A past updated_at, set directly: the trigger runs only for the columns a person edits.
update public.qr_codes set updated_at = '2026-01-01T00:00:00Z'
where code in ('TESTQRA2', 'TESTQRA3');

-- ---------------------------------------------------------------------------------------------
-- resolve_qr_code: anyone may look up a code
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();

select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRA2')),
  'test-a', 'anon turns a table code into its restaurant'
);
select is(
  (select restaurant_name from public.resolve_qr_code('TESTQRA2')),
  'Test Kitchen A', 'with the restaurant''s name'
);
select is(
  (select table_id from public.resolve_qr_code('TESTQRA2')),
  tests.uid('table_a'), 'and its table'
);
select is(
  (select table_label from public.resolve_qr_code('TESTQRA2')),
  '12', 'and the table''s label'
);
select is(
  (select kind::text from public.resolve_qr_code('TESTQRA2')),
  'table', 'and the kind of code'
);
select is(
  (select restaurant_slug from public.resolve_qr_code('testqra2')),
  'test-a', 'lower case is read as upper case'
);
select is(
  (select restaurant_slug from public.resolve_qr_code(' TESTQ-RA2 ')),
  'test-a', 'spaces and dashes are ignored'
);

select is(
  (select row(table_id, table_label, kind::text)::text from public.resolve_qr_code('TESTQRA3')),
  row(null::uuid, null::text, 'counter')::text, 'a counter code has no table'
);

select is_empty(
  $$select * from public.resolve_qr_code('ZZZZZZZZ')$$, 'an unknown code finds nothing'
);
select is_empty(
  $$select * from public.resolve_qr_code('TESTQRA0')$$,
  'a code with a character outside the alphabet finds nothing'
);
select is_empty($$select * from public.resolve_qr_code('')$$, 'an empty code finds nothing');
select is_empty($$select * from public.resolve_qr_code(null)$$, 'no code finds nothing');
select is_empty(
  $$select * from public.resolve_qr_code('TESTQRA2TESTQRA2')$$, 'a code that is too long finds nothing'
);
select is_empty(
  $$select * from public.resolve_qr_code('TESTQRA4')$$,
  'the code of an inactive table finds nothing'
);
select is_empty(
  $$select * from public.resolve_qr_code('TESTQRD2')$$,
  'a draft restaurant''s code finds nothing for anon'
);

-- Signed-in people look codes up the same way.
select tests.authenticate_as_anonymous('anon_x');
select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRB2')),
  'test-b', 'an anonymous session looks a code up'
);

select tests.authenticate_as('guest_g');
select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRA2')),
  'test-a', 'a guest looks a code up'
);

select tests.authenticate_as('stranger');
select is_empty(
  $$select * from public.resolve_qr_code('TESTQRD2')$$,
  'a draft restaurant''s code finds nothing for other signed-in people'
);

select tests.authenticate_as('owner_d');
select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRD2')),
  'test-d', 'the owner tries their draft restaurant''s code'
);

-- ---------------------------------------------------------------------------------------------
-- resolve_qr_code: scans are counted on the server
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();

-- TESTQRA2 was found 8 times above: 7 as anon and once as guest G.
select is(
  (select scan_count from public.qr_codes where code = 'TESTQRA2'),
  8, 'every lookup that finds a code counts one scan'
);
select is(
  (select scan_count from public.qr_codes where code = 'TESTQRA4'),
  0, 'an inactive table''s code is not counted'
);
select is(
  (select scan_count from public.qr_codes where code = 'TESTQRD2'),
  1, 'a draft restaurant''s code is counted only for its owner''s lookup'
);
select is(
  (select updated_at from public.qr_codes where code = 'TESTQRA2'),
  '2026-01-01T00:00:00Z'::timestamptz, 'a scan leaves updated_at alone'
);

update public.qr_codes set kind = 'flyer' where code = 'TESTQRA3';
select is(
  (select updated_at from public.qr_codes where code = 'TESTQRA3'),
  now(), 'editing a code still moves updated_at'
);

select tests.as_anon();
select throws_ok(
  $$update public.qr_codes set scan_count = 1000$$,
  '42501', null, 'anon cannot change scan counts directly'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$update public.qr_codes set scan_count = 1000$$,
  '42501', null, 'a guest cannot change scan counts directly'
);

-- A paused restaurant's codes still open its page, as its profile does.
select tests.as_postgres();
update public.restaurants set status = 'paused' where id = tests.uid('rest_b');

select tests.as_anon();
select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRB2')),
  'test-b', 'a paused restaurant''s code still finds it'
);

-- ---------------------------------------------------------------------------------------------
-- get_my_restaurants
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.guest_restaurants set last_visit_at = now() - interval '2 days'
where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_a');
update public.guest_restaurants set last_visit_at = now() - interval '1 hour'
where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_b');
-- A visit to a restaurant that is a draft again is not listed.
insert into public.guest_restaurants (guest_id, restaurant_id, visit_count)
values (tests.uid('guest_g'), tests.uid('rest_d'), 1);

select tests.authenticate_as('guest_h');
select is(
  (select array_agg(slug) from public.get_my_restaurants()),
  array['test-b', 'test-a'], 'a guest sees their restaurants, newest visit first'
);
select is(
  (select visit_count from public.get_my_restaurants() where slug = 'test-a'),
  2, 'with their visit count'
);
select is(
  (select status::text from public.get_my_restaurants() where slug = 'test-b'),
  'paused', 'and each restaurant''s status'
);
select is(
  (select name from public.get_my_restaurants() where slug = 'test-a'),
  'Test Kitchen A', 'and its name'
);
select ok(
  (select last_visit_at is not null and points_balance >= 0
   from public.get_my_restaurants() where slug = 'test-b'),
  'and the last visit and points balance'
);

select tests.authenticate_as('guest_g');
select is(
  (select array_agg(slug) from public.get_my_restaurants()),
  array['test-a'], 'another guest sees only their own, without the draft restaurant'
);

select tests.authenticate_as_anonymous('anon_x');
select is_empty(
  $$select * from public.get_my_restaurants()$$, 'an anonymous session has no restaurants'
);

select tests.authenticate_as('stranger');
select is_empty(
  $$select * from public.get_my_restaurants()$$, 'someone without a guest profile has none'
);

select tests.authenticate_as('owner_a');
select is_empty(
  $$select * from public.get_my_restaurants()$$,
  'a restaurant''s owner does not see its guests through Home'
);

select tests.as_anon();
select throws_ok(
  $$select * from public.get_my_restaurants()$$,
  '42501', null, 'anon cannot call get_my_restaurants'
);

-- ---------------------------------------------------------------------------------------------
-- restaurant-media
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select public from storage.buckets where id = 'restaurant-media'),
  true, 'logos and menu photos are in a public bucket'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'restaurant-media'),
  array['image/webp'], 'that takes WebP files only'
);
select is(
  (select file_size_limit from storage.buckets where id = 'restaurant-media'),
  2097152::bigint, 'of at most 2 MiB'
);

select * from finish();
rollback;
