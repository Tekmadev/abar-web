-- W6: a tablet becomes a restaurant's Orders screen through a one-time code, reads only its own
-- restaurant's board, moves orders along, and hears only its restaurant's Realtime topic.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(77);

-- Anonymous sessions for the tablets in this file (the world's anon_x and anon_y stay diners).
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
select tests.uid(t), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}', '{}',
  now(), now()
from unnest(array['tablet_1', 'tablet_2', 'tablet_3']) t;

-- ---------------------------------------------------------------------------------------------
-- The restaurants a person runs
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  (select jsonb_path_query_array(public.get_managed_restaurants(), '$[*].slug')),
  '["test-a"]'::jsonb,
  'an owner sees the restaurant they run'
);
select is(
  public.get_managed_restaurants() -> 0 ->> 'role', 'owner', 'with their role'
);

select tests.authenticate_as('manager_a');
select is(public.get_managed_restaurants() -> 0 ->> 'role', 'manager', 'a manager sees theirs too');

select tests.authenticate_as('guest_g');
select is(public.get_managed_restaurants(), '[]'::jsonb, 'a diner runs none');

select tests.authenticate_as_anonymous('owner_a');
select is(public.get_managed_restaurants(), '[]'::jsonb, 'an anonymous token runs none, whatever account it names');

select tests.as_anon();
select throws_ok(
  $$ select public.get_managed_restaurants() $$, '42501', null, 'signed out callers cannot ask'
);

-- ---------------------------------------------------------------------------------------------
-- Step one: an owner or manager asks for a code
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
create temp table codes (name text primary key, code text);
grant all on codes to authenticated;
insert into codes values ('one', public.start_device_pairing(tests.uid('rest_a'), '  Kitchen  '));
select ok((select code ~ '^[0-9a-f]{64}$' from codes where name = 'one'), 'the code is 64 hex characters');

select tests.as_postgres();
select is(
  (select label from private.device_pairings where code_hash = encode(extensions.digest((select code from codes where name = 'one'), 'sha256'), 'hex')),
  'Kitchen',
  'only its hash is kept, with the trimmed name'
);
select ok(
  (select expires_at between now() + interval '9 minutes' and now() + interval '11 minutes'
   from private.device_pairings
   where code_hash = encode(extensions.digest((select code from codes where name = 'one'), 'sha256'), 'hex')),
  'and it lasts ten minutes'
);

select tests.authenticate_as('manager_a');
insert into codes values ('two', public.start_device_pairing(tests.uid('rest_a'), 'Bar'));
select ok((select code from codes where name = 'two') is not null, 'a manager may ask too');

select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_b'), 'Kitchen') $$,
  '42501', null, 'but not for another restaurant'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_a'), '   ') $$,
  '22023', null, 'a screen needs a name'
);
select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_a'), repeat('x', 61)) $$,
  '22023', null, 'of at most 60 characters'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_a'), 'Kitchen') $$,
  '42501', null, 'a diner cannot ask'
);

select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_a'), 'Kitchen') $$,
  '42501', null, 'nor an anonymous token, whatever account it names'
);

select tests.as_anon();
select throws_ok(
  $$ select public.start_device_pairing(tests.uid('rest_a'), 'Kitchen') $$,
  '42501', null, 'nor someone signed out'
);

select tests.authenticate_as('stranger');
select throws_ok(
  $$ select count(*) from private.device_pairings $$,
  '42501', null, 'nobody reads the codes table'
);

-- ---------------------------------------------------------------------------------------------
-- Step two: the tablet's own anonymous session redeems the code
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  public.complete_device_pairing((select code from codes where name = 'one')) ->> 'error',
  'not_anonymous',
  'a person''s account cannot become a screen'
);

select tests.authenticate_as_anonymous('tablet_1');
create temp table paired as
select public.complete_device_pairing((select code from codes where name = 'one')) as answer;
select is((select answer ->> 'ok' from paired), 'true', 'an anonymous session redeems the code');
select is(
  (select answer #>> '{device,restaurant_id}' from paired), tests.uid('rest_a')::text,
  'and becomes a device of that restaurant'
);
select is((select answer #>> '{device,label}' from paired), 'Kitchen', 'with the screen''s name');

select tests.as_postgres();
select is(
  (select auth_user_id from public.devices where id = (select (answer #>> '{device,id}')::uuid from paired)),
  tests.uid('tablet_1'),
  'the device is that session'
);
select is(
  (select created_by from public.devices where id = (select (answer #>> '{device,id}')::uuid from paired)),
  tests.uid('owner_a'),
  'set up by the owner who asked for the code'
);
select is(
  (select device_token_hash from public.devices where id = (select (answer #>> '{device,id}')::uuid from paired)),
  null,
  'and has no token of its own'
);
select is(
  (select action from public.audit_log where target_id = (select (answer #>> '{device,id}')::uuid from paired)),
  'device.paired',
  'the audit log records it'
);

select tests.authenticate_as_anonymous('tablet_2');
select is(
  public.complete_device_pairing((select code from codes where name = 'one')) ->> 'error',
  'expired',
  'a code works once'
);
select is(public.complete_device_pairing(repeat('0', 64)) ->> 'error', 'expired', 'an unknown code does not work');
select is(public.complete_device_pairing('not a code') ->> 'error', 'expired', 'nor something that is not a code');
select is(public.complete_device_pairing(null) ->> 'error', 'expired', 'nor no code');

select tests.authenticate_as_anonymous('tablet_1');
select is(
  public.complete_device_pairing((select code from codes where name = 'two')) ->> 'error',
  'already_paired',
  'a screen cannot become a second one'
);

select tests.as_postgres();
update private.device_pairings set expires_at = now() - interval '1 second'
where code_hash = encode(extensions.digest((select code from codes where name = 'two'), 'sha256'), 'hex');
select tests.authenticate_as_anonymous('tablet_2');
select is(
  public.complete_device_pairing((select code from codes where name = 'two')) ->> 'error',
  'expired',
  'a code out of time does not work'
);

-- A code whose owner no longer runs the restaurant does not work either.
select tests.authenticate_as('manager_a');
insert into codes values ('three', public.start_device_pairing(tests.uid('rest_a'), 'Patio'));
select tests.as_postgres();
delete from public.restaurant_members where user_id = tests.uid('manager_a');
select tests.authenticate_as_anonymous('tablet_2');
select is(
  public.complete_device_pairing((select code from codes where name = 'three')) ->> 'error',
  'expired',
  'a code from someone who left the restaurant does not work'
);

-- ---------------------------------------------------------------------------------------------
-- The board
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_1');
create temp table board as select public.get_orders_board() as answer;
select is((select answer #>> '{restaurant,slug}' from board), 'test-a', 'the screen reads its restaurant''s board');
select is((select answer #>> '{device,label}' from board), 'Kitchen', 'and its own name');
select is(
  (select jsonb_path_query_array(answer, '$.active[*].id') from board),
  jsonb_build_array(tests.uid('order_g_a')),
  'the active orders are its restaurant''s only'
);
select is(
  (select answer #>> '{active,0,items,0,name_snapshot}' from board), 'Spaghetti',
  'each with its lines'
);
select is((select answer ->> 'done_count' from board), '0', 'nothing is done yet');
select ok((select (answer ->> 'server_time')::timestamptz is not null from board), 'with the database''s time');

select tests.as_postgres();
select ok(
  (select last_seen_at is not null from public.devices where auth_user_id = tests.uid('tablet_1')),
  'reading the board marks the screen as seen'
);

-- The kitchen works in the order orders came in: an older order comes first, and a new one
-- joins at the end, so the cards already on screen stay where they are.
insert into public.orders (id, restaurant_id, guest_id, user_id, table_id, table_label, channel,
  subtotal_cents, currency, idempotency_key, created_at)
values
  (tests.uid('order_early_a'), tests.uid('rest_a'), tests.uid('guest_g'), tests.uid('guest_g'),
    tests.uid('table_a'), '12', 'web', 2000, 'CAD', 'idem-key-early-a', now() - interval '10 minutes');
select tests.authenticate_as_anonymous('tablet_1');
select is(
  (select jsonb_path_query_array(public.get_orders_board(), '$.active[*].id')),
  jsonb_build_array(tests.uid('order_early_a'), tests.uid('order_g_a')),
  'active orders come oldest first'
);
select tests.as_postgres();
select set_config('abar.allow_append_only_change', 'on', true);
delete from public.order_events where order_id = tests.uid('order_early_a');
delete from public.orders where id = tests.uid('order_early_a');
select set_config('abar.allow_append_only_change', '', true);

select tests.authenticate_as('owner_a');
select is(public.get_orders_board(), null, 'an owner''s own session is not a screen');
select tests.authenticate_as('guest_g');
select is(public.get_orders_board(), null, 'nor is a diner');
select tests.authenticate_as_anonymous('anon_x');
select is(public.get_orders_board(), null, 'nor an anonymous diner');

select tests.authenticate_as_anonymous('tablet_1');
select is(
  (select count(*)::int from public.orders), 0,
  'a screen cannot read orders directly, only its board'
);
select is(
  (select count(*)::int from public.devices), 0,
  'nor the devices table'
);

-- ---------------------------------------------------------------------------------------------
-- Moving orders along
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_1');
create temp table accepted as
select public.set_order_status(tests.uid('order_g_a'), 'new', 'accepted') as answer;
select is((select answer ->> 'ok' from accepted), 'true', 'the screen accepts an order');
select is((select answer #>> '{order,status}' from accepted), 'accepted', 'and gets it back as it is now');

select tests.as_postgres();
select is(
  (select actor_device_id from public.order_events
   where order_id = tests.uid('order_g_a') and status = 'accepted'),
  (select id from public.devices where auth_user_id = tests.uid('tablet_1')),
  'the order''s history names the screen'
);

select tests.authenticate_as_anonymous('tablet_1');
select is(
  public.set_order_status(tests.uid('order_g_a'), 'new', 'accepted') ->> 'error', 'changed',
  'a second tap on what another screen already did says it changed'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'new', 'accepted') #>> '{order,status}', 'accepted',
  'with the order as it is now'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'accepted', 'served') ->> 'error', 'not_allowed',
  'a step the order cannot take is refused'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'accepted', null) ->> 'error', 'not_allowed',
  'as is no step'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'accepted', 'cancelled', '  ') ->> 'error',
  'reason_required',
  'cancelling needs a reason'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'accepted', 'cancelled', repeat('x', 201)) ->> 'error',
  'reason_required',
  'of at most 200 characters'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'accepted', 'ready') #>> '{order,status}', 'ready',
  'the screen marks it ready'
);
select is(
  public.set_order_status(tests.uid('order_g_a'), 'ready', 'served') #>> '{order,status}', 'served',
  'then served'
);

select is(
  (public.get_orders_board() -> 'active'), '[]'::jsonb, 'a served order leaves the active list'
);
select is(
  (select jsonb_path_query_array(public.get_orders_board(), '$.done[*].id')),
  jsonb_build_array(tests.uid('order_g_a')),
  'and is done today'
);
select is(public.get_orders_board() ->> 'done_count', '1', 'counted');

select is(
  public.set_order_status(tests.uid('order_h_b'), 'new', 'accepted') ->> 'error', 'not_found',
  'another restaurant''s order is not found'
);
select tests.as_postgres();
select is(
  (select status::text from public.orders where id = tests.uid('order_h_b')), 'new',
  'and stays as it was'
);

-- Members can move their restaurant's orders too; others cannot.
select tests.authenticate_as('owner_b');
select is(
  public.set_order_status(tests.uid('order_h_b'), 'new', 'cancelled', 'Kitchen closed early') #>> '{order,cancel_reason}',
  'Kitchen closed early',
  'an owner cancels their restaurant''s order with a reason'
);
select tests.authenticate_as('guest_h');
select is(
  public.set_order_status(tests.uid('order_h_b'), 'cancelled', 'served') ->> 'error', 'not_found',
  'the diner who placed an order cannot move it'
);
select tests.authenticate_as_anonymous('owner_b');
select is(
  public.set_order_status(tests.uid('order_h_b'), 'cancelled', 'served') ->> 'error', 'not_found',
  'nor can an anonymous token that names a member'
);
select tests.as_anon();
select throws_ok(
  $$ select public.set_order_status(tests.uid('order_h_b'), 'new', 'accepted') $$,
  '42501', null, 'nor someone signed out'
);

-- ---------------------------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_1');
select ok(private.can_join_topic('orders:' || tests.uid('rest_a')), 'the screen hears its restaurant''s orders');
select ok(not private.can_join_topic('orders:' || tests.uid('rest_b')), 'but not another restaurant''s');
select ok(
  not private.can_join_topic('order:' || tests.uid('order_g_a')),
  'nor a diner''s own order channel'
);

select tests.authenticate_as_anonymous('anon_x');
select ok(not private.can_join_topic('orders:' || tests.uid('rest_a')), 'an anonymous diner hears no restaurant');

-- ---------------------------------------------------------------------------------------------
-- Signing a screen out
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_3');
select is(public.leave_orders_screen(), false, 'a session that is no screen has nothing to sign out');

select tests.authenticate_as_anonymous('tablet_1');
select is(public.leave_orders_screen(), true, 'the screen signs itself out');
select is(public.get_orders_board(), null, 'and reads no board after');
select ok(not private.can_join_topic('orders:' || tests.uid('rest_a')), 'nor hears its restaurant');

select tests.as_postgres();
select ok(
  exists (select 1 from public.audit_log where action = 'device.left'),
  'the audit log records it'
);

-- An owner can revoke a screen through the devices table, which ends it the same way.
select tests.authenticate_as('owner_a');
insert into codes values ('four', public.start_device_pairing(tests.uid('rest_a'), 'Pass'));
select tests.authenticate_as_anonymous('tablet_3');
select is(
  public.complete_device_pairing((select code from codes where name = 'four')) ->> 'ok', 'true',
  'a new screen is set up'
);
select tests.authenticate_as('owner_a');
select is(
  public.sign_out_screen((select id from public.devices where label = 'Pass')) ->> 'ok', 'true',
  'the owner signs it out from the settings'
);
select tests.authenticate_as_anonymous('tablet_3');
select is(public.get_orders_board(), null, 'a revoked screen reads no board');

select * from finish();
rollback;
