-- The dashboard's settings: ordering, the Orders screens, closing for a while and deleting.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(59);

-- A has one tablet in use, and one that was signed out before.
update public.devices set auth_user_id = tests.uid('anon_x') where id = tests.uid('device_a');
insert into public.devices (id, restaurant_id, label, auth_user_id, revoked_at) values
  (tests.uid('device_gone'), tests.uid('rest_a'), 'Old tablet', tests.uid('anon_y'), now());
insert into private.staff_unlocks (device_id, staff_id, expires_at)
values (tests.uid('device_a'), tests.uid('staff_a'), now() + interval '5 minutes');

create function tests.settings(p_restaurant text)
returns jsonb
language sql
as $$ select public.get_restaurant_settings(tests.uid(p_restaurant)) $$;
-- How often something is in the restaurant's log.
create function tests.logged(p_restaurant text, p_action text)
returns bigint
language sql
security definer
as $$
  select count(*) from public.audit_log l
  where l.restaurant_id = tests.uid(p_restaurant) and l.action = p_action
$$;
create function tests.status_of(p_restaurant text)
returns text
language sql
security definer
as $$ select r.status::text from public.restaurants r where r.id = tests.uid(p_restaurant) $$;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$select tests.settings('rest_a')$$, '42501', null, 'nobody looks without signing in');
select throws_ok(
  $$select public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen A')$$, '42501', null,
  'or deletes a restaurant'
);
select tests.as_service();
select throws_ok(
  $$select public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen A')$$, '42501', null,
  'the service role deletes none either'
);

select tests.authenticate_as('owner_b');
select throws_ok($$select tests.settings('rest_a')$$, '42501', null, 'another owner does not look');
select throws_ok(
  $$select public.save_ordering(tests.uid('rest_a'), false, 'https://order.example.test')$$,
  '42501', null, 'or change how guests order'
);
select throws_ok(
  $$select public.set_restaurant_paused(tests.uid('rest_a'), true)$$, '42501', null, 'or close it'
);
select is(
  public.sign_out_screen(tests.uid('device_a')), '{"ok": false, "error": "not_found"}',
  'or sign its screen out'
);
select throws_ok(
  $$select public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen A')$$, '42501', null,
  'or delete it'
);
select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.set_restaurant_paused(tests.uid('rest_a'), true)$$, '42501', null,
  'a guest closes nothing'
);
select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$select public.set_restaurant_paused(tests.uid('rest_a'), true)$$, '42501', null,
  'and neither does a session without an account'
);

-- ---------------------------------------------------------------------------------------------
-- What there is
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select is(tests.settings('rest_a') ->> 'status', 'live', 'a manager sees that it is open');
select is(tests.settings('rest_a') -> 'takes_orders', 'true', 'that guests order through Abar');
select is(
  (select array_agg(s ->> 'label') from jsonb_array_elements(tests.settings('rest_a') -> 'screens') s),
  array['Front tablet'], 'the screen in use, not the one signed out before'
);
select is(
  (select array_agg(k order by k)
    from jsonb_array_elements(tests.settings('rest_a') -> 'screens') s, jsonb_object_keys(s) k),
  array['id', 'label', 'last_seen_at', 'paired_at'], 'and nothing secret about it'
);
select is(tests.settings('rest_a') -> 'guests', '2', 'how many guests it has');
select is(tests.settings('rest_a') -> 'waiting_rewards', '2', 'and the rewards they still hold');

-- ---------------------------------------------------------------------------------------------
-- How guests order
-- ---------------------------------------------------------------------------------------------

select is(
  public.save_ordering(tests.uid('rest_a'), false, '  ') ->> 'error', 'needs_link',
  'without orders through Abar there is a link to where they go'
);
select throws_ok(
  $$select public.save_ordering(tests.uid('rest_a'), false, 'http://order.example.test')$$,
  '22023', null, 'a safe one'
);
select throws_ok(
  $$select public.save_ordering(tests.uid('rest_a'), null, null)$$, '22023', null,
  'one of the two is chosen'
);
select is(
  public.save_ordering(tests.uid('rest_a'), false, ' https://order.example.test/a ')
    -> 'settings' ->> 'order_url',
  'https://order.example.test/a', 'the link is kept'
);
select is(tests.settings('rest_a') -> 'takes_orders', 'false', 'guests do not order here now');
select is(tests.logged('rest_a', 'restaurant.ordering_changed'), 1::bigint, 'the log says so');
select is(
  public.save_ordering(tests.uid('rest_a'), true, 'https://order.example.test/a')
    -> 'settings' -> 'order_url',
  'null', 'back on, the link goes: guests would find it while the restaurant is closed'
);
select tests.as_postgres();
select is(
  (select ordering_mode::text from public.restaurants where id = tests.uid('rest_a')),
  'abar_screen', 'and orders go to the Orders screen'
);
update public.restaurants set ordering_mode = 'abar_screen_printer' where id = tests.uid('rest_a');
select tests.authenticate_as('manager_a');
select is(
  (public.save_ordering(tests.uid('rest_a'), true, null) -> 'ok'), 'true', 'saved as it was'
);
select tests.as_postgres();
select is(
  (select ordering_mode::text from public.restaurants where id = tests.uid('rest_a')),
  'abar_screen_printer', 'a printer set up by Abar stays'
);

-- ---------------------------------------------------------------------------------------------
-- The screens
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select is(
  public.sign_out_screen(tests.uid('device_a')) -> 'settings' -> 'screens', '[]',
  'a manager signs the tablet out'
);
select is(tests.logged('rest_a', 'device.signed_out'), 1::bigint, 'the log says so');
select is(
  public.sign_out_screen(tests.uid('device_a')) -> 'ok', 'true', 'twice is no problem'
);
select is(
  public.sign_out_screen(tests.uid('device_b')) ->> 'error', 'not_found',
  'another restaurant''s tablet is not there'
);
select tests.as_postgres();
select is(
  (select count(*) from private.staff_unlocks where device_id = tests.uid('device_a')), 0::bigint,
  'nobody''s PIN is still open on it'
);
select tests.authenticate_as_anonymous('anon_x');
select is(public.get_orders_board(), null, 'and the tablet sees no orders any more');

-- ---------------------------------------------------------------------------------------------
-- Closing for a while
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select is(
  public.set_restaurant_paused(tests.uid('rest_a'), true) -> 'settings' ->> 'status', 'paused',
  'a manager closes it for a while'
);
select is(tests.logged('rest_a', 'restaurant.paused'), 1::bigint, 'the log says so');
select is(
  public.set_restaurant_paused(tests.uid('rest_a'), true) -> 'ok', 'true', 'twice is no problem'
);
select tests.as_anon();
select is(
  (select status::text from public.get_restaurant_profile('test-a')), 'paused',
  'guests still find it, and read that it is closed'
);
select is(
  (select restaurant_slug from public.resolve_qr_code('TESTQRA2')), 'test-a',
  'and its codes still lead to the menu'
);
select tests.as_postgres();
select is(
  private.order_refusal(
    (select r from public.restaurants r where r.id = tests.uid('rest_a')), tests.uid('guest_g')
  ),
  'restaurant_unavailable', 'but nobody orders'
);
select tests.authenticate_as('manager_a');
select is(
  public.set_restaurant_paused(tests.uid('rest_a'), false) -> 'settings' ->> 'status', 'live',
  'and it opens again'
);
select is(tests.logged('rest_a', 'restaurant.resumed'), 1::bigint, 'which the log says too');
select tests.authenticate_as('owner_d');
select is(
  public.set_restaurant_paused(tests.uid('rest_d'), false) ->> 'error', 'not_open',
  'a draft is opened by its setup, not from here'
);
select is(tests.status_of('rest_d'), 'draft', 'so it stays one');

-- ---------------------------------------------------------------------------------------------
-- Deleting
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select is(
  public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen A') ->> 'error', 'owner_only',
  'a manager does not delete'
);
select tests.authenticate_as('owner_a');
select is(
  public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen') ->> 'error', 'wrong_name',
  'the owner types its name'
);
select is(
  public.delete_restaurant(tests.uid('rest_a'), 'test  kitchen a ') ->> 'error', 'orders_open',
  'not while a guest waits for an order'
);
select tests.as_postgres();
update public.orders set status = 'accepted' where id = tests.uid('order_g_a');
update public.orders set status = 'preparing' where id = tests.uid('order_g_a');
update public.orders set status = 'ready' where id = tests.uid('order_g_a');
update public.orders set status = 'served' where id = tests.uid('order_g_a');
update public.devices set revoked_at = null where id = tests.uid('device_a');
update public.menu_imports set status = 'processing' where id = tests.uid('import_a');
select tests.authenticate_as('owner_a');
select is(
  public.delete_restaurant(tests.uid('rest_a'), 'test  kitchen a '), '{"ok": true}',
  'then it is deleted'
);
select is(public.get_managed_restaurants(), '[]', 'its owner runs it no more');
select throws_ok(
  $$select public.delete_restaurant(tests.uid('rest_a'), 'Test Kitchen A')$$, '42501', null,
  'and cannot delete it twice'
);
select tests.as_anon();
select is(
  (select count(*) from public.get_restaurant_profile('test-a')), 0::bigint, 'guests do not find it'
);
select is(
  (select count(*) from public.resolve_qr_code('TESTQRA2')), 0::bigint, 'its codes lead nowhere'
);
select tests.authenticate_as('guest_g');
select is(
  (select count(*) from public.get_my_restaurants()), 0::bigint, 'and it is gone from their Home'
);
select tests.as_postgres();
select is(
  (select count(*) from public.devices where restaurant_id = tests.uid('rest_a') and revoked_at is null),
  0::bigint, 'its screens are signed out'
);
select is(
  (select status::text from public.menu_imports where id = tests.uid('import_a')), 'failed',
  'a menu being read is given up'
);
select is(
  (select row(
    (select count(*) from public.orders where restaurant_id = tests.uid('rest_a')),
    (select count(*) from public.consents where restaurant_id = tests.uid('rest_a')),
    (select count(*) from public.points_ledger where restaurant_id = tests.uid('rest_a'))
  )::text),
  '(1,2,3)', 'the orders, consents and points stay on record'
);
select is(
  (select jsonb_array_length(l.details -> 'members') from public.audit_log l
    where l.restaurant_id = tests.uid('rest_a') and l.action = 'restaurant.deleted'),
  2, 'and the log keeps what bringing it back takes'
);
select is(
  (select slug from public.restaurants where id = tests.uid('rest_a')), 'test-a',
  'an address guests know is never given to another'
);
select throws_ok(
  $$update public.restaurants set status = 'live' where id = tests.uid('rest_a')$$, '23514', null,
  'a deleted restaurant is never open'
);

select tests.authenticate_as('owner_d');
select is(
  public.delete_restaurant(tests.uid('rest_d'), 'Test Kitchen D'), '{"ok": true}',
  'a draft can be deleted too'
);
select tests.as_postgres();
select ok(
  (select slug ~ '^deleted-' from public.restaurants where id = tests.uid('rest_d')),
  'and its address is free again'
);

select * from finish();
rollback;
