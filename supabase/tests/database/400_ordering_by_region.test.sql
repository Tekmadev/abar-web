-- No ordering with Abar in Quebec yet: whoever saves the province and however, the restaurant
-- keeps its menu and its rewards, and takes no orders.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(31);

create function tests.ordering(p_restaurant text)
returns text
language sql
security definer
as $$
  select r.ordering_mode::text || ' ' || coalesce(r.external_order_url, '-')
  from public.restaurants r where r.id = tests.uid(p_restaurant)
$$;
create function tests.settings(p_restaurant text)
returns jsonb
language sql
as $$ select public.get_restaurant_settings(tests.uid(p_restaurant)) $$;

-- ---------------------------------------------------------------------------------------------
-- Where
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(r order by r) from unnest(array[
    'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'
  ]) r where not private.region_takes_orders(r)),
  array['QC'], 'every province and territory takes orders but Quebec'
);
select is(
  (select array_agg(r) from unnest(array[
    'QC', 'qc', ' QC ', 'Quebec', 'QUEBEC', 'Québec', 'QUÉBEC', 'pq'
  ]) r where private.region_takes_orders(r)),
  null, 'Quebec counts however it is typed'
);
select ok(private.region_takes_orders(null), 'a restaurant that has not said where it is yet');

-- ---------------------------------------------------------------------------------------------
-- An owner sets a restaurant up in Quebec
-- ---------------------------------------------------------------------------------------------

select is(tests.ordering('rest_a'), 'abar_screen -', 'a restaurant takes orders to start with');
select tests.authenticate_as('owner_a');
select is(
  tests.settings('rest_a') -> 'can_take_orders', 'true', 'and its owner may choose how'
);
select lives_ok(
  $$update public.restaurants set city = 'Montréal', region = 'QC' where id = tests.uid('rest_a')$$,
  'its owner saves that it is in Quebec'
);
select is(tests.ordering('rest_a'), 'loyalty_only -', 'which ends ordering, without asking for a link');
select is(
  tests.settings('rest_a') -> 'can_take_orders', 'false', 'the settings page is told so'
);
select is(tests.settings('rest_a') -> 'takes_orders', 'false', 'and that guests do not order');
select is(
  public.get_opening(tests.uid('rest_a')) -> 'takes_orders', 'false',
  'so are the pages about its codes'
);
select is(
  public.save_ordering(tests.uid('rest_a'), true, null),
  '{"ok": false, "error": "not_in_region"}'::jsonb, 'nobody there switches ordering on'
);
select is(tests.ordering('rest_a'), 'loyalty_only -', 'and nothing changed');
select throws_ok(
  $$update public.restaurants set ordering_mode = 'abar_screen' where id = tests.uid('rest_a')$$,
  '42501', null, 'nor by writing the row'
);

select is(
  public.save_ordering(tests.uid('rest_a'), false, 'https://order.example.test/a') -> 'ok', 'true',
  'a link to where it does take orders is fine'
);
select is(tests.ordering('rest_a'), 'loyalty_only https://order.example.test/a', 'and is kept');
select is(
  public.save_ordering(tests.uid('rest_a'), false, ' ') -> 'settings' -> 'order_url', 'null',
  'and may go again'
);
select throws_ok(
  $$select public.save_ordering(tests.uid('rest_a'), false, 'http://order.example.test')$$,
  '22023', null, 'a link is a whole https address there too'
);

-- ---------------------------------------------------------------------------------------------
-- What guests get
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select is(
  (select p.status::text || ' ' || p.ordering_mode::text from public.get_restaurant_profile('test-a') p),
  'live loyalty_only', 'guests see an open restaurant with a menu to read'
);
select tests.authenticate_as('guest_h');
select is(
  public.place_order(jsonb_build_object(
    'restaurantSlug', 'test-a',
    'channel', 'web',
    'tableId', tests.uid('table_a'),
    'idempotencyKey', gen_random_uuid(),
    'lines', jsonb_build_array(jsonb_build_object(
      'itemId', tests.uid('item_a_published'), 'variantId', null, 'optionIds', '[]'::jsonb,
      'quantity', 1
    ))
  )),
  '{"ok": false, "issues": [{"line": -1, "code": "ordering_off"}]}'::jsonb,
  'an order is refused'
);
select tests.as_postgres();
select is(
  (select private.order_refusal(r, tests.uid('guest_h')) from public.restaurants r
   where r.id = tests.uid('rest_a')),
  'ordering_off', 'and so is a group that orders together'
);

-- ---------------------------------------------------------------------------------------------
-- However the row is written
-- ---------------------------------------------------------------------------------------------

update public.restaurants set ordering_mode = 'abar_screen_printer' where id = tests.uid('rest_a');
select is(tests.ordering('rest_a'), 'loyalty_only -', 'not even Abar switches it on by hand');
insert into public.restaurants (id, slug, name, region)
values (tests.uid('rest_q'), 'test-q', 'Test Q', 'Québec');
select is(tests.ordering('rest_q'), 'loyalty_only -', 'a new row in Quebec starts without');

alter table public.restaurants disable trigger hold_ordering;
select throws_ok(
  $$update public.restaurants set ordering_mode = 'abar_screen' where id = tests.uid('rest_a')$$,
  '23514', null, 'and a check holds it, trigger or not'
);
select throws_ok(
  $$update public.restaurants set region = 'ON' where id = tests.uid('rest_a')$$,
  '23514', null, 'elsewhere the link is still needed'
);
alter table public.restaurants enable trigger hold_ordering;

-- ---------------------------------------------------------------------------------------------
-- Picked by mistake
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select lives_ok(
  $$update public.restaurants set region = 'ON' where id = tests.uid('rest_a')$$,
  'a manager corrects the province'
);
select is(tests.ordering('rest_a'), 'abar_screen -', 'and it takes orders as before');
select is(
  public.save_ordering(tests.uid('rest_a'), false, null) ->> 'error', 'needs_link',
  'where ordering is open, going without it takes a link'
);
select is(
  public.save_ordering(tests.uid('rest_a'), false, 'https://order.example.test/a') -> 'ok', 'true',
  'a restaurant that chose a link'
);
select lives_ok(
  $$update public.restaurants set region = 'BC' where id = tests.uid('rest_a')$$, 'and moves'
);
select is(
  tests.ordering('rest_a'), 'loyalty_only https://order.example.test/a', 'keeps what it chose'
);
select throws_ok(
  $$select public.save_ordering(tests.uid('rest_b'), true, null)$$,
  '42501', null, 'another restaurant''s ordering is not theirs to change'
);

select * from finish();
rollback;
