-- W6: place_order() prices orders on the server, get_my_order() reads one back, and order
-- changes go out on private Realtime channels only the right people may join.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(87);

-- ---------------------------------------------------------------------------------------------
-- Test helpers: a cart line and a whole order, from the names of things in the world
-- ---------------------------------------------------------------------------------------------

create function tests.line(
  p_item text,
  p_variant text,
  p_options text[] default '{}',
  p_quantity int default 1,
  p_notes text default null
)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'itemId', tests.uid(p_item),
    'variantId', case when p_variant is not null then tests.uid(p_variant) end,
    'optionIds', coalesce((select jsonb_agg(tests.uid(o) order by n) from unnest(p_options) with ordinality u (o, n)), '[]'),
    'quantity', p_quantity,
    'notes', p_notes
  )) || case when p_variant is null then '{"variantId": null}'::jsonb else '{}'::jsonb end
$$;

create function tests.order_input(
  p_slug text,
  p_lines jsonb,
  p_key text,
  p_table text default null,
  p_table_label text default null,
  p_notes text default null
)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'restaurantSlug', p_slug,
    'tableId', case when p_table is not null then tests.uid(p_table) end,
    'channel', 'web',
    'lines', p_lines,
    'idempotencyKey', tests.uid(p_key)
  )
  || case when p_table_label is not null then jsonb_build_object('tableLabel', p_table_label) else '{}' end
  || case when p_notes is not null then jsonb_build_object('notes', p_notes) else '{}' end
$$;

-- The issue codes an answer holds, in order.
create function tests.issue_codes(p_answer jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(i ->> 'code' order by n), '{}')
  from jsonb_array_elements(p_answer -> 'issues') with ordinality e (i, n)
$$;

-- The local time in Toronto (restaurant A) shifted by some minutes, as HH:MM.
create function tests.toronto_time(p_shift_minutes int)
returns text
language sql
stable
as $$
  select to_char((now() at time zone 'America/Toronto') + make_interval(mins => p_shift_minutes), 'HH24:MI')
$$;

-- Opening hours every day from p_from to p_to minutes away from now (Toronto time).
create function tests.hours_around_now(p_from int, p_to int)
returns jsonb
language sql
stable
as $$
  select jsonb_agg(jsonb_build_object(
    'day', d, 'open', tests.toronto_time(p_from), 'close', tests.toronto_time(p_to)
  ))
  from generate_series(0, 6) d
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Spaghetti at A is served all day for these tests; one test puts a window back.
update public.menu_sections set availability_id = null where id = tests.uid('section_a_published');

-- The spaghetti, full size, with cream: 1800 + 200 cents.
create temporary table cream_line as
select tests.line('item_a_published', 'variant_a_published_full', array['option_a_cream'], 2, ' No basil ') as l;
grant select on cream_line to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Who may place an order
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-anon', 'table_a')) $$,
  '42501', null,
  'a visitor without a session cannot place an order'
);
select throws_ok(
  $$ select public.get_my_order(tests.uid('order_g_a')) $$,
  '42501', null,
  'a visitor without a session cannot read an order'
);

select tests.as_service();
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-service', 'table_a')) $$,
  '42501', null,
  'the service role cannot place an order for nobody'
);

-- ---------------------------------------------------------------------------------------------
-- A signed-in diner places an order
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');

create temporary table placed as
select public.place_order(tests.order_input(
  'TEST-A', jsonb_build_array((select l from cream_line)), 'key-g-1', 'table_a', null, '  Birthday table  '
)) as answer;

select is((select answer -> 'ok' from placed), 'true'::jsonb, 'the order is placed');
select is((select answer -> 'replayed' from placed), 'false'::jsonb, 'it is a new order');
select is(
  (select (answer #>> '{order,subtotal_cents}')::int from placed), 4000,
  'the server prices it: (1800 full size + 200 cream) x 2'
);
select is((select answer #>> '{order,currency}' from placed), 'CAD', 'in the restaurant''s currency');
select is((select answer #>> '{order,status}' from placed), 'new', 'it starts as new');
select is((select answer #>> '{order,table_label}' from placed), '12', 'at the QR code''s table');
select is((select answer #>> '{order,notes}' from placed), 'Birthday table', 'with the order notes, trimmed');
select is(
  (select (answer #>> '{order,daily_number}')::int from placed), 2,
  'it gets the next number of the day (the world already has #1)'
);
select is(
  (select answer #> '{order,items,0}' from placed),
  jsonb_build_object(
    'item_id', tests.uid('item_a_published'),
    'name_snapshot', 'Spaghetti',
    'variant_snapshot', jsonb_build_object('id', tests.uid('variant_a_published_full'), 'name', 'Full', 'price_cents', 1800),
    'modifiers_snapshot', jsonb_build_array(jsonb_build_object(
      'group_id', tests.uid('group_a'), 'group', 'Choose a sauce', 'option_id', tests.uid('option_a_cream'),
      'name', 'Cream', 'price_delta_cents', 200, 'free', false
    )),
    'quantity', 2,
    'unit_price_cents', 2000,
    'line_total_cents', 4000,
    'notes', 'No basil',
    'has_note', true,
    'member_id', null,
    'for_everyone', false
  ),
  'its line is a snapshot of the dish, size and sauce as priced'
);

select tests.as_postgres();
select is(
  (select row(o.user_id, o.guest_id, o.channel, o.table_id, o.idempotency_key)::text
   from public.orders o where o.id = (select (answer #>> '{order,id}')::uuid from placed)),
  row(tests.uid('guest_g'), tests.uid('guest_g'), 'web'::public.order_channel, tests.uid('table_a'),
    tests.uid('key-g-1')::text)::text,
  'the order belongs to the diner and their guest profile, with the table and key'
);
select is(
  (select array_agg(e.status::text || ':' || coalesce(e.actor_user_id::text, '')) from public.order_events e
   where e.order_id = (select (answer #>> '{order,id}')::uuid from placed)),
  array['new:' || tests.uid('guest_g')],
  'its history starts with "new", by the diner'
);
select is(
  (select count(*)::int from public.print_jobs j where j.order_id = (select (answer #>> '{order,id}')::uuid from placed)),
  0,
  'no kitchen ticket while the restaurant does not print orders'
);

-- The same request again, as after a lost answer: the same order, nothing new.
select tests.authenticate_as('guest_g');
create temporary table replay as
select public.place_order(tests.order_input(
  'test-a', jsonb_build_array((select l from cream_line)), 'key-g-1', 'table_a'
)) as answer;
select is((select answer -> 'replayed' from replay), 'true'::jsonb, 'a retried request says so');
select is(
  (select answer #>> '{order,id}' from replay), (select answer #>> '{order,id}' from placed),
  'and answers with the order placed the first time'
);
select is(
  (select count(*)::int from public.orders o where o.user_id = tests.uid('guest_g')), 2,
  'without placing a second one'
);

-- ---------------------------------------------------------------------------------------------
-- The client never sets a price
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-tamper-1', 'table_a') || '{"subtotalCents": 1}') $$,
  '22023', null,
  'an order with a total of its own is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line) || '{"unitPriceCents": 1}'), 'key-tamper-2', 'table_a')) $$,
  '22023', null,
  'a line with a price of its own is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line) || '{"quantity": 0}'), 'key-tamper-3', 'table_a')) $$,
  '22023', null,
  'a quantity of 0 is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line) || '{"quantity": 1.5}'), 'key-tamper-4', 'table_a')) $$,
  '22023', null,
  'a quantity that is not whole is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line) || '{"quantity": "2"}'), 'key-tamper-5', 'table_a')) $$,
  '22023', null,
  'a quantity written as text is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-tamper-6', 'table_a') || '{"idempotencyKey": "again"}') $$,
  '22023', null,
  'a key that is not a UUID is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-tamper-7', 'table_a') || '{"channel": "pos"}') $$,
  '22023', null,
  'an unknown channel is refused'
);
select throws_ok(
  $$ select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-tamper-8', 'table_a', null, repeat('x', 501))) $$,
  '22023', null,
  'order notes over 500 characters are refused'
);
select throws_ok(
  $$ select public.place_order('[]'::jsonb) $$,
  '22023', null,
  'an order that is not an object is refused'
);

-- ---------------------------------------------------------------------------------------------
-- Anonymous sessions order too; the table can be typed
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
create temporary table anon_placed as
select public.place_order(tests.order_input(
  'test-a',
  jsonb_build_array(tests.line('item_a_published', 'variant_a_published_half', array['option_a_tomato'])),
  'key-x-1', null, '  12 '
)) as answer;
select is((select answer -> 'ok' from anon_placed), 'true'::jsonb, 'an anonymous session can order');
select is(
  (select answer #>> '{order,table_label}' from anon_placed), '12',
  'a typed table number finds the table, spaces aside'
);
select is((select (answer #>> '{order,subtotal_cents}')::int from anon_placed), 1200, 'half size with tomato is 1200');
select tests.as_postgres();
select is(
  (select o.guest_id from public.orders o where o.id = (select (answer #>> '{order,id}')::uuid from anon_placed)),
  null,
  'an anonymous order has no guest profile until the diner signs in'
);

-- ---------------------------------------------------------------------------------------------
-- What a diner can fix comes back as issues, all at once
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');

select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array((select l from cream_line)), 'key-h-table-1', null, 'Patio 9'
  ))),
  array['table_not_found'],
  'a table number the restaurant does not have'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array((select l from cream_line)), 'key-h-table-2', 'table_b'
  ))),
  array['table_not_found'],
  'another restaurant''s table'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array((select l from cream_line)), 'key-h-table-3'
  ))),
  array['table_required'],
  'no table at a restaurant that has tables'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-a', '[]', 'key-h-empty', 'table_a'))),
  array['cart_empty'],
  'an empty order'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a',
    jsonb_build_array(
      tests.line('item_b_published', 'variant_b_published_full', array['option_b_cream']),
      tests.line('item_a_draft', 'variant_a_draft_full', array['option_a_cream'])
    ),
    'key-h-items', 'table_a'
  ))),
  array['item_not_found', 'item_not_found'],
  'another restaurant''s dish and a dish only on the draft menu, both reported'
);
select is(
  (public.place_order(tests.order_input(
    'test-a',
    jsonb_build_array((select l from cream_line), tests.line('item_b_published', 'variant_b_published_full')),
    'key-h-lines', 'table_a'
  )) -> 'issues'),
  jsonb_build_array(jsonb_build_object('line', 1, 'code', 'item_not_found')),
  'an issue names its line'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array(tests.line('item_a_published', null, array['option_a_cream'])), 'key-h-variant-1', 'table_a'
  ))),
  array['variant_required'],
  'no size picked'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array(tests.line('item_a_published', 'variant_b_published_full', array['option_a_cream'])), 'key-h-variant-2', 'table_a'
  ))),
  array['variant_not_found'],
  'another dish''s size'
);
select is(
  public.place_order(tests.order_input(
    'test-a', jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full')), 'key-h-mod-1', 'table_a'
  )) -> 'issues',
  jsonb_build_array(jsonb_build_object(
    'line', 0, 'code', 'too_few_options', 'groupId', tests.uid('group_a'), 'min', 1, 'selected', 0
  )),
  'no sauce, when one is required'
);
select is(
  public.place_order(tests.order_input(
    'test-a',
    jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full', array['option_a_cream', 'option_a_tomato'])),
    'key-h-mod-2', 'table_a'
  )) -> 'issues',
  jsonb_build_array(jsonb_build_object(
    'line', 0, 'code', 'too_many_options', 'groupId', tests.uid('group_a'), 'max', 1, 'selected', 2
  )),
  'two sauces, when one is the most'
);
select is(
  public.place_order(tests.order_input(
    'test-a',
    jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full', array['option_b_cream', 'option_a_cream', 'option_a_cream'])),
    'key-h-mod-3', 'table_a'
  )) -> 'issues',
  jsonb_build_array(
    jsonb_build_object('line', 0, 'code', 'option_not_found', 'optionId', tests.uid('option_b_cream')),
    jsonb_build_object('line', 0, 'code', 'option_duplicate', 'optionId', tests.uid('option_a_cream'))
  ),
  'another restaurant''s sauce and the same sauce twice'
);

select tests.as_postgres();
update public.modifier_options set is_available = false where id = tests.uid('option_a_cream');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-mod-4', 'table_a')) -> 'issues',
  jsonb_build_array(
    jsonb_build_object('line', 0, 'code', 'option_unavailable', 'optionId', tests.uid('option_a_cream'), 'groupId', tests.uid('group_a')),
    jsonb_build_object('line', 0, 'code', 'too_few_options', 'groupId', tests.uid('group_a'), 'min', 1, 'selected', 0)
  ),
  'a sauce switched off, which also leaves the group short'
);
select tests.as_postgres();
update public.modifier_options set is_available = true where id = tests.uid('option_a_cream');

update public.menu_items set is_available = false where id = tests.uid('item_a_published');
select tests.authenticate_as('guest_h');
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-off', 'table_a'))),
  array['item_unavailable'],
  'a dish the restaurant switched off'
);
select tests.as_postgres();
update public.menu_items set is_available = true, sold_out_until = now() + interval '3 hours'
where id = tests.uid('item_a_published');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-sold-out', 'table_a')) -> 'issues',
  jsonb_build_array(jsonb_build_object('line', 0, 'code', 'item_sold_out', 'until', now() + interval '3 hours')),
  'a dish sold out, with when it comes back'
);
select tests.as_postgres();
update public.menu_items set sold_out_until = now() - interval '1 minute' where id = tests.uid('item_a_published');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-back', 'table_a')) -> 'ok',
  'true'::jsonb,
  'a dish whose sold-out time has passed can be ordered again'
);

-- A section served only later today (from 2 to 3 hours from now, every day).
select tests.as_postgres();
update public.availability_windows
set days = array[0, 1, 2, 3, 4, 5, 6]::smallint[],
  start_time = tests.toronto_time(120)::time, end_time = tests.toronto_time(180)::time
where id = tests.uid('window_a');
update public.menu_sections set availability_id = tests.uid('window_a') where id = tests.uid('section_a_published');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-window-1', 'table_a')) -> 'issues',
  jsonb_build_array(jsonb_build_object('line', 0, 'code', 'not_available_now', 'section', 'Pasta')),
  'a dish from a section not served now'
);
select tests.as_postgres();
update public.availability_windows
set start_time = tests.toronto_time(-60)::time, end_time = tests.toronto_time(60)::time
where id = tests.uid('window_a');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-window-2', 'table_a')) -> 'ok',
  'true'::jsonb,
  'the same section while it is served (a window across midnight included)'
);
select tests.as_postgres();
update public.menu_sections set availability_id = null where id = tests.uid('section_a_published');

-- Free choices: the first pick that costs extra is free.
update public.modifier_groups set free_quantity = 1 where id = tests.uid('group_a');
select tests.authenticate_as('guest_h');
create temporary table free_pick as
select public.place_order(tests.order_input(
  'test-a', jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full', array['option_a_cream'])),
  'key-h-free', 'table_a'
)) as answer;
select is((select (answer #>> '{order,subtotal_cents}')::int from free_pick), 1800, 'a free sauce costs nothing');
select is(
  (select answer #> '{order,items,0,modifiers_snapshot,0,free}' from free_pick), 'true'::jsonb,
  'and its snapshot says it was free'
);
select tests.as_postgres();
update public.modifier_groups set free_quantity = 0 where id = tests.uid('group_a');

-- ---------------------------------------------------------------------------------------------
-- The restaurant must be live, take orders through Abar and be open
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-d', jsonb_build_array((select l from cream_line)), 'key-h-draft'))),
  array['restaurant_unavailable'],
  'a draft restaurant takes no orders'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input('no-such-place', jsonb_build_array((select l from cream_line)), 'key-h-nowhere'))),
  array['restaurant_unavailable'],
  'nor does a restaurant that does not exist'
);
select tests.authenticate_as('owner_d');
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-d', jsonb_build_array((select l from cream_line)), 'key-d-own'))),
  array['restaurant_unavailable'],
  'not even from its own owner before it goes live'
);

select tests.as_postgres();
update public.restaurants set status = 'paused' where id = tests.uid('rest_b');
select tests.authenticate_as('guest_h');
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-b', jsonb_build_array(tests.line('item_b_published', 'variant_b_published_full', array['option_b_cream'])), 'key-h-paused', 'table_b'
  ))),
  array['restaurant_unavailable'],
  'a paused restaurant takes no orders'
);
select tests.as_postgres();
update public.restaurants set status = 'live' where id = tests.uid('rest_b');

update public.restaurants
set ordering_mode = 'loyalty_only', external_order_url = 'https://order.example.test/a'
where id = tests.uid('rest_a');
select tests.authenticate_as('guest_h');
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-loyalty', 'table_a'))),
  array['ordering_off'],
  'a restaurant that takes orders elsewhere'
);
select tests.as_postgres();
update public.restaurants set ordering_mode = 'abar_screen' where id = tests.uid('rest_a');

update public.restaurants set hours = tests.hours_around_now(120, 180) where id = tests.uid('rest_a');
select tests.authenticate_as('guest_h');
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-closed', 'table_a'))),
  array['restaurant_closed'],
  'a restaurant that is closed now'
);
select tests.as_postgres();
update public.restaurants set hours = tests.hours_around_now(-60, 60) where id = tests.uid('rest_a');
select tests.authenticate_as('guest_h');
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-h-open', 'table_a')) -> 'ok',
  'true'::jsonb,
  'and the same restaurant while it is open'
);

-- A restaurant that prints its orders gets a kitchen ticket for each printer. (Hari has placed
-- five orders by now, so someone else orders from here on.)
select tests.as_postgres();
update public.restaurants set ordering_mode = 'abar_screen_printer' where id = tests.uid('rest_a');
select tests.authenticate_as('stranger');
create temporary table printed as
select public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-s-print', 'table_a')) as answer;
select tests.as_postgres();
select is(
  (select array_agg(j.printer_id) from public.print_jobs j where j.order_id = (select (answer #>> '{order,id}')::uuid from printed)),
  array[tests.uid('printer_a')],
  'an order at a restaurant that prints gets a ticket queued for its printer'
);
update public.restaurants set ordering_mode = 'abar_screen' where id = tests.uid('rest_a');

-- ---------------------------------------------------------------------------------------------
-- At most 5 orders in 10 minutes per account
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_y');
select is(
  (select count(*)::int from generate_series(1, 5) n
   where public.place_order(tests.order_input(
     'test-a', jsonb_build_array((select l from cream_line)), 'key-y-' || n, 'table_a'
   )) ->> 'ok' = 'true'),
  5,
  'five orders in a row go through'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-y-6', 'table_a'))),
  array['too_many_orders'],
  'the sixth within 10 minutes is refused'
);
select is(
  public.place_order(tests.order_input('test-a', jsonb_build_array((select l from cream_line)), 'key-y-1', 'table_a')) -> 'replayed',
  'true'::jsonb,
  'a retry of an order already placed still answers'
);

-- ---------------------------------------------------------------------------------------------
-- Prices too large to place here
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.item_variants set price_cents = 9900000 where id = tests.uid('variant_a_published_full');
update public.modifier_options set price_delta_cents = 200000 where id = tests.uid('option_a_cream');
select tests.authenticate_as('stranger');
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full', array['option_a_cream'])), 'key-s-big-1', 'table_a'
  ))),
  array['subtotal_too_large'],
  'a dish priced over $100,000 with its choices'
);
select is(
  tests.issue_codes(public.place_order(tests.order_input(
    'test-a', jsonb_build_array(tests.line('item_a_published', 'variant_a_published_full', array['option_a_tomato'], 11)), 'key-s-big-2', 'table_a'
  ))),
  array['subtotal_too_large'],
  'an order over $1,000,000'
);
select tests.as_postgres();
update public.item_variants set price_cents = 1800 where id = tests.uid('variant_a_published_full');
update public.modifier_options set price_delta_cents = 200 where id = tests.uid('option_a_cream');

-- ---------------------------------------------------------------------------------------------
-- A restaurant that has not set up its tables
-- ---------------------------------------------------------------------------------------------

update public.dining_tables set active = false where restaurant_id = tests.uid('rest_a');
select tests.authenticate_as('stranger');
create temporary table untabled as
select public.place_order(tests.order_input(
  'test-a', jsonb_build_array((select l from cream_line)), 'key-s-typed', null, ' Bar 3 '
)) as answer;
create temporary table untabled_none as
select public.place_order(tests.order_input(
  'test-a', jsonb_build_array((select l from cream_line)), 'key-s-no-table'
)) as answer;
select is(
  (select (answer ->> 'ok') || ' ' || (answer #>> '{order,table_label}') from untabled),
  'true Bar 3',
  'a restaurant without tables keeps the table number as the diner typed it'
);
select is(
  (select (answer ->> 'ok') || ' ' || coalesce(answer #>> '{order,table_label}', 'no table') from untabled_none),
  'true no table',
  'and takes an order without one'
);
select tests.as_postgres();
select is(
  (select o.table_id from public.orders o where o.id = (select (answer #>> '{order,id}')::uuid from untabled)),
  null,
  'a typed table number points at no table'
);
update public.dining_tables set active = true where restaurant_id = tests.uid('rest_a');

-- ---------------------------------------------------------------------------------------------
-- get_my_order
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  public.get_my_order((select (answer #>> '{order,id}')::uuid from placed)),
  (select answer -> 'order' from placed),
  'the diner reads their order back as it was placed'
);
select is(
  public.get_my_order(tests.uid('order_h_b')), null,
  'but not someone else''s'
);
select is(public.get_my_order(tests.uid('no-such-order')), null, 'nor one that does not exist');
select tests.authenticate_as('owner_a');
select is(
  public.get_my_order((select (answer #>> '{order,id}')::uuid from placed)), null,
  'get_my_order is for the diner; members read their orders through the tables'
);

-- An order changed by the restaurant reads back with its new status.
select tests.as_postgres();
update public.orders set status = 'accepted' where id = (select (answer #>> '{order,id}')::uuid from placed);
select tests.authenticate_as('guest_g');
select is(
  public.get_my_order((select (answer #>> '{order,id}')::uuid from placed)) ->> 'status', 'accepted',
  'the diner sees the restaurant accept it'
);

-- ---------------------------------------------------------------------------------------------
-- Live updates: what goes out, and who may join which channel
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(
  exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'public.orders'::regclass and t.tgname = 'orders_broadcast' and t.tgenabled = 'O'
  ),
  'every new order and change is broadcast'
);
select is(
  private.order_broadcast(
    (select o from public.orders o where o.id = (select (answer #>> '{order,id}')::uuid from placed)), 'UPDATE'
  ),
  (select jsonb_build_object(
    'operation', 'UPDATE',
    'record', jsonb_build_object(
      'id', o.id, 'restaurant_id', o.restaurant_id, 'daily_number', 2, 'status', 'accepted',
      'subtotal_cents', 4000, 'currency', 'CAD', 'table_label', '12', 'cancel_reason', null,
      'created_at', o.created_at, 'updated_at', o.updated_at
    )
  ) from public.orders o where o.id = (select (answer #>> '{order,id}')::uuid from placed)),
  'the broadcast holds the order''s number, status, total and table, never the diner or their notes'
);
select ok(
  exists (
    select 1 from pg_policies p
    where p.schemaname = 'realtime' and p.tablename = 'messages'
      and p.policyname = 'diners and members receive their order updates'
      and p.cmd = 'SELECT' and p.roles = '{authenticated}'
  ),
  'joining a private channel is checked by a policy on realtime.messages, for signed-in roles only'
);
select is(
  (select count(*)::int from pg_policies p
   where p.schemaname = 'realtime' and p.tablename = 'messages' and p.cmd <> 'SELECT'
     and p.policyname = 'diners and members receive their order updates'),
  0,
  'and nobody may send on these channels'
);

select tests.authenticate_as('guest_g');
select ok(
  private.can_join_topic('order:' || (select answer #>> '{order,id}' from placed)),
  'the diner may join their order''s channel'
);
select ok(not private.can_join_topic('order:' || tests.uid('order_h_b')), 'but not another diner''s');
select ok(not private.can_join_topic('orders:' || tests.uid('rest_a')), 'nor the restaurant''s channel');
select ok(not private.can_join_topic('order:not-a-uuid'), 'a topic that is not an order id is refused');
select ok(not private.can_join_topic('chat:' || tests.uid('rest_a')), 'any other topic is refused');
select ok(not private.can_join_topic(null), 'no topic is refused');

select tests.authenticate_as_anonymous('anon_x');
select ok(
  private.can_join_topic('order:' || (select answer #>> '{order,id}' from anon_placed)),
  'an anonymous session may join its own order''s channel'
);

select tests.authenticate_as('owner_a');
select ok(private.can_join_topic('orders:' || tests.uid('rest_a')), 'an owner may join their restaurant''s channel');
select ok(not private.can_join_topic('orders:' || tests.uid('rest_b')), 'but not another restaurant''s');
select ok(
  not private.can_join_topic('order:' || (select answer #>> '{order,id}' from placed)),
  'nor a diner''s own channel'
);
select tests.authenticate_as('manager_a');
select ok(private.can_join_topic('orders:' || tests.uid('rest_a')), 'a manager may join it too');

select tests.as_anon();
select throws_ok(
  $$ select private.can_join_topic('orders:' || tests.uid('rest_a')) $$,
  '42501', null,
  'a visitor without a session cannot even ask'
);

select * from finish();
rollback;
