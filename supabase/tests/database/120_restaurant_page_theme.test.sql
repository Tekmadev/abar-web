-- Restaurant page colors: restaurants.page_theme, returned by get_restaurant_profile and
-- get_my_restaurants next to theme. Only server code writes it for now; members, diners and
-- anon cannot. Allowed and denied cases as anon, a guest, a member and a stranger.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(20);

-- ---------------------------------------------------------------------------------------------
-- The column
-- ---------------------------------------------------------------------------------------------

select is(
  (select data_type::text from information_schema.columns
   where table_schema = 'public' and table_name = 'restaurants' and column_name = 'page_theme'),
  'jsonb', 'restaurants has page colors, stored as jsonb'
);
select is(
  (select is_nullable::text from information_schema.columns
   where table_schema = 'public' and table_name = 'restaurants' and column_name = 'page_theme'),
  'YES', 'and may be empty (Abar''s light page)'
);
select is(
  (select count(*)::integer from public.restaurants
   where id in (tests.uid('rest_a'), tests.uid('rest_b'), tests.uid('rest_d'))
     and page_theme is not null),
  0, 'a restaurant has no page colors until they are set'
);

select throws_ok(
  $$update public.restaurants set page_theme = '["#141210"]' where id = tests.uid('rest_a')$$,
  '23514', null, 'page colors are an object'
);

-- ---------------------------------------------------------------------------------------------
-- Reading it
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select is(
  (select page_theme from public.get_restaurant_profile('test-a')),
  null, 'a restaurant without page colors returns none'
);

select tests.as_postgres();
update public.restaurants
set page_theme = '{"scheme":"dark","bg":"#141210","surface":"#211E1A","sunken":"#0B0A09","ink":"#F5EFE6","muted":"#B3AA9E","line":"#3A342C","primarySoft":"#3A3020"}'
where id = tests.uid('rest_a');

select tests.as_anon();
select is(
  (select page_theme ->> 'scheme' from public.get_restaurant_profile('test-a')),
  'dark', 'anon reads a restaurant''s page colors on its profile'
);
select is(
  (select page_theme ->> 'bg' from public.get_restaurant_profile('test-a')),
  '#141210', 'all of them'
);
select is(
  (select name from public.get_restaurant_profile('test-a')),
  'Test Kitchen A', 'the rest of the profile is unchanged'
);
select is(
  (select count(*)::integer from public.get_restaurant_profile('test-d')),
  0, 'a draft restaurant is still hidden'
);

select tests.authenticate_as('guest_h');
select is(
  (select page_theme ->> 'primarySoft' from public.get_my_restaurants() where slug = 'test-a'),
  '#3A3020', 'Home returns the page colors of a diner''s restaurant'
);
select is(
  (select page_theme from public.get_my_restaurants() where slug = 'test-b'),
  null, 'and none for a restaurant without them'
);
select is(
  (select array_agg(slug order by slug) from public.get_my_restaurants()),
  array['test-a', 'test-b'], 'Home lists the same restaurants as before'
);

-- ---------------------------------------------------------------------------------------------
-- Writing it: server code only, for now
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.restaurants set page_theme = null where id = tests.uid('rest_a')$$,
  '42501', null, 'an owner cannot change the page colors directly yet'
);
select is(
  tests.rows($$update public.restaurants set theme = theme where id = tests.uid('rest_a')$$),
  1, 'though they can still change the theme'
);

select tests.authenticate_as('guest_h');
select throws_ok(
  $$update public.restaurants set page_theme = null where id = tests.uid('rest_a')$$,
  '42501', null, 'a diner cannot change them'
);

select tests.authenticate_as('stranger');
select throws_ok(
  $$update public.restaurants set page_theme = null where id = tests.uid('rest_a')$$,
  '42501', null, 'nor can a stranger'
);

select tests.as_anon();
select throws_ok(
  $$select page_theme from public.restaurants$$,
  '42501', null, 'anon cannot read the table itself'
);

-- ---------------------------------------------------------------------------------------------
-- Privileges: the functions keep theirs
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(
  has_function_privilege('anon', 'public.get_restaurant_profile(text)', 'execute')
  and has_function_privilege('authenticated', 'public.get_restaurant_profile(text)', 'execute')
  and has_function_privilege('service_role', 'public.get_restaurant_profile(text)', 'execute'),
  'anyone and server code may still read a profile'
);
select ok(
  has_function_privilege('authenticated', 'public.get_my_restaurants()', 'execute')
  and not has_function_privilege('anon', 'public.get_my_restaurants()', 'execute')
  and not has_function_privilege('service_role', 'public.get_my_restaurants()', 'execute'),
  'Home is still for signed-in diners only'
);
select ok(
  not has_column_privilege('authenticated', 'public.restaurants', 'page_theme', 'insert')
  and not has_column_privilege('authenticated', 'public.restaurants', 'page_theme', 'update')
  and not has_column_privilege('anon', 'public.restaurants', 'page_theme', 'select'),
  'signed-in users may not write the column, and anon may not read it'
);

select * from finish();
rollback;
