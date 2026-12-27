-- A test restaurant that takes orders at any time (20270111090000_order_any_time): who may switch
-- it, that it only exists for a restaurant the team marked, and that hours count as before for
-- everyone else.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(38);

-- ---------------------------------------------------------------------------------------------
-- A is a test restaurant, and closed now. So is its pasta, which is served later today.
-- ---------------------------------------------------------------------------------------------

create function tests.toronto_time(p_shift_minutes int)
returns text
language sql
stable
as $$
  select to_char((now() at time zone 'America/Toronto') + make_interval(mins => p_shift_minutes), 'HH24:MI')
$$;

insert into private.test_restaurants (restaurant_id) values (tests.uid('rest_a'));
update public.restaurants set hours = (
  select jsonb_agg(jsonb_build_object(
    'day', d, 'open', tests.toronto_time(120), 'close', tests.toronto_time(240)
  )) from generate_series(0, 6) d
)
where id in (tests.uid('rest_a'), tests.uid('rest_b'));
update public.availability_windows
set days = array[0, 1, 2, 3, 4, 5, 6]::smallint[],
  start_time = tests.toronto_time(150)::time, end_time = tests.toronto_time(180)::time
where id = tests.uid('window_a');
update public.menu_sections set availability_id = tests.uid('window_a')
where id = tests.uid('section_a_published');
update public.guests set email = 'gita@example.test' where id = tests.uid('guest_g');

-- What comes back for a spaghetti at A: 'ok', or why not.
create function tests.order_at_a(p_key text)
returns text
language sql
as $$
  select case when (a ->> 'ok')::boolean then 'ok' else a -> 'issues' -> 0 ->> 'code' end
  from public.place_order(jsonb_build_object(
    'restaurantSlug', 'test-a',
    'tableId', tests.uid('table_a'),
    'channel', 'web',
    'lines', jsonb_build_array(jsonb_build_object(
      'itemId', tests.uid('item_a_published'),
      'variantId', tests.uid('variant_a_published_full'),
      'optionIds', jsonb_build_array(tests.uid('option_a_cream')),
      'quantity', 1
    )),
    'idempotencyKey', tests.uid(p_key)
  )) a
$$;
-- How many of the parts of a restaurant's menu are served only at some time.
create function tests.timed_sections(p_slug text)
returns bigint
language sql
as $$
  select count(*)
  from jsonb_array_elements(public.get_published_menu(p_slug) -> 'menus') m,
    jsonb_array_elements(m -> 'sections') s
  where jsonb_typeof(s -> 'availability') = 'object'
$$;
create function tests.switched(p_restaurant text)
returns bigint
language sql
security definer
as $$
  select count(*) from public.audit_log l
  where l.restaurant_id = tests.uid(p_restaurant)
    and l.action = 'restaurant.order_any_time_changed'
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- The list is the team's
-- ---------------------------------------------------------------------------------------------

select ok(
  (select c.relrowsecurity from pg_class c where c.oid = 'private.test_restaurants'::regclass),
  'the list has row level security on'
);
select tests.as_anon();
select throws_ok('select * from private.test_restaurants', '42501', null, 'anon does not read it');
select tests.authenticate_as('owner_a');
select throws_ok(
  'select * from private.test_restaurants', '42501', null, 'nor does an owner'
);
select throws_ok(
  $$insert into private.test_restaurants (restaurant_id) values (tests.uid('rest_a'))$$,
  '42501', null, 'or put a restaurant on it'
);
select tests.as_service();
select throws_ok(
  'select * from private.test_restaurants', '42501', null, 'nor does server code'
);

-- ---------------------------------------------------------------------------------------------
-- Off at first: the hours count
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(tests.order_at_a('key-off'), 'restaurant_closed', 'a closed test restaurant takes no order');
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start off')) ->> 'error',
  'restaurant_closed', 'and no group starts there'
);
select tests.as_anon();
select is(
  (select jsonb_array_length(hours) from public.get_restaurant_profile('test-a')), 7,
  'guests see its hours'
);
select is(tests.timed_sections('test-a'), 1::bigint, 'and when its pasta is served');

-- ---------------------------------------------------------------------------------------------
-- Who may switch it
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), true)$$, '42501', null,
  'nobody does without signing in'
);
select tests.as_service();
select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), true)$$, '42501', null,
  'nor does server code'
);
select tests.authenticate_as('owner_b');
select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), true)$$, '42501', null,
  'nor another owner'
);
select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), true)$$, '42501', null, 'nor a guest'
);
select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), true)$$, '42501', null,
  'nor an anonymous session'
);

select tests.authenticate_as('owner_b');
select is(
  public.get_restaurant_settings(tests.uid('rest_b')) -> 'order_any_time', 'null'::jsonb,
  'the owner of any other restaurant is not told of a switch'
);
select is(
  public.set_order_any_time(tests.uid('rest_b'), true), '{"ok": false, "error": "not_found"}'::jsonb,
  'and has none to use'
);
select tests.as_postgres();
select is(
  private.order_any_time(tests.uid('rest_b')), false, 'so its hours keep counting'
);

-- ---------------------------------------------------------------------------------------------
-- On: the time of day stops nothing
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.get_restaurant_settings(tests.uid('rest_a')) -> 'order_any_time', 'false'::jsonb,
  'its owner finds the switch, off'
);
select throws_ok(
  $$select public.set_order_any_time(tests.uid('rest_a'), null)$$, '22023', null,
  'it is on or off'
);
select is(
  public.set_order_any_time(tests.uid('rest_a'), true) -> 'settings' -> 'order_any_time',
  'true'::jsonb, 'and switches it on'
);
select is(
  public.set_order_any_time(tests.uid('rest_a'), true) ->> 'ok', 'true', 'twice is no problem'
);
select is(tests.switched('rest_a'), 1::bigint, 'and is one change in the log');

select tests.authenticate_as('guest_g');
select is(
  tests.order_at_a('key-on'), 'ok', 'a guest orders pasta while it is closed and none is served'
);
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start on')) ->> 'ok', 'true',
  'and starts a group'
);
select tests.as_postgres();
select is(
  private.price_order_lines(r, jsonb_build_array(jsonb_build_object(
    'itemId', tests.uid('item_a_published'), 'variantId', tests.uid('variant_a_published_full'),
    'optionIds', jsonb_build_array(tests.uid('option_a_cream')), 'quantity', 1
  ))) -> 'issues',
  '[]'::jsonb, 'whose dishes are priced the same way'
) from public.restaurants r where r.id = tests.uid('rest_a');

select tests.as_anon();
select is(
  (select hours from public.get_restaurant_profile('test-a')), '[]'::jsonb,
  'guests are not told it is closed'
);
select is(
  (select name from public.get_restaurant_profile('test-a')), 'Test Kitchen A',
  'and the rest of the profile is as before'
);
select is(tests.timed_sections('test-a'), 0::bigint, 'nor that the pasta is not served now');
select tests.as_postgres();
select is(
  public.get_published_menu('test-a') -> 'menus' -> 0 -> 'sections',
  (
    select jsonb_agg(jsonb_set(s, '{availability}', 'null') order by n)
    from jsonb_array_elements(private.menu_sections_json(tests.uid('menu_a_published')))
      with ordinality e (s, n)
  ),
  'the menu is otherwise the same, in the same order'
);
select is(private.without_times('[]'), '[]'::jsonb, 'a menu without sections stays one');
select is(
  (select jsonb_array_length(hours) from public.restaurants where id = tests.uid('rest_a')), 7,
  'its own hours are kept'
);
select is(
  (select jsonb_array_length(hours) from public.get_restaurant_profile('test-b')), 7,
  'another restaurant shows its hours'
);
select is(
  (select private.order_refusal(r, tests.uid('guest_h')) from public.restaurants r
   where r.id = tests.uid('rest_b')),
  'restaurant_closed', 'and is closed when it is closed'
);

-- What else stops an order still does.
update public.restaurants set status = 'paused' where id = tests.uid('rest_a');
select tests.authenticate_as('guest_g');
select is(
  tests.order_at_a('key-paused'), 'restaurant_unavailable', 'closed for a while is still closed'
);
select tests.as_postgres();
update public.restaurants set status = 'live' where id = tests.uid('rest_a');
update public.menu_items set is_available = false where id = tests.uid('item_a_published');
select tests.authenticate_as('guest_g');
select is(
  tests.order_at_a('key-gone'), 'item_unavailable', 'and a dish switched off is still off'
);
select tests.as_postgres();
update public.menu_items set is_available = true where id = tests.uid('item_a_published');

-- ---------------------------------------------------------------------------------------------
-- And off again
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.set_order_any_time(tests.uid('rest_a'), false) -> 'settings' -> 'order_any_time',
  'false'::jsonb, 'its owner switches it off'
);
select tests.authenticate_as('guest_g');
select is(tests.order_at_a('key-off-again'), 'restaurant_closed', 'and the hours count again');
select tests.as_anon();
select is(
  (select jsonb_array_length(hours) from public.get_restaurant_profile('test-a')), 7,
  'and show again'
);

select * from finish();
rollback;
