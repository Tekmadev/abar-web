-- W8a: order alerts. Whom to tell about an order, once per step, and forgetting phones that no
-- longer have the app. The web server calls these with the service role.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(36);

create temp table alerts (name text primary key, alert jsonb);
grant all on alerts to service_role;

-- begin_order_alert() as the web server, kept under a name.
create function tests.alert(p_name text, p_order text, p_status public.order_status)
returns jsonb
language plpgsql
as $$
declare
  v_alert jsonb;
begin
  v_alert := public.begin_order_alert(tests.uid(p_order), p_status);
  insert into alerts values (p_name, v_alert) on conflict (name) do update set alert = excluded.alert;
  return v_alert;
end;
$$;

-- A phone's row in push_tokens, by what its token holds.
create function tests.phone(p_token text)
returns uuid
language sql
security definer
as $$ select id from public.push_tokens where expo_push_token = 'ExponentPushToken[' || p_token || ']' $$;

create function tests.phone_is_on(p_token text)
returns boolean
language sql
security definer
as $$ select disabled_at is null from public.push_tokens where id = tests.phone(p_token) $$;

create function tests.begun(p_order text)
returns int
language sql
security definer
as $$ select count(*)::int from private.order_alerts where order_id = tests.uid(p_order) $$;

-- ---------------------------------------------------------------------------------------------
-- Who may call them
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  $$ select public.begin_order_alert(tests.uid('order_g_a'), 'ready') $$,
  '42501', null, 'a guest cannot ask for the phones to tell about an order'
);
select throws_ok(
  $$ select public.record_push_tickets('[]') $$, '42501', null, 'nor record tickets'
);
select throws_ok('select public.get_due_push_tickets()', '42501', null, 'nor read them');
select throws_ok(
  $$ select public.finish_push_tickets('{}') $$, '42501', null, 'nor finish them'
);
select tests.authenticate_as('owner_a');
select throws_ok(
  $$ select public.begin_order_alert(tests.uid('order_g_a'), 'ready') $$,
  '42501', null, 'the people of the restaurant cannot read a guest''s push token either'
);
select throws_ok('select * from private.order_alerts', '42501', null, 'the alerts are private');
select tests.as_anon();
select throws_ok(
  $$ select public.begin_order_alert(tests.uid('order_g_a'), 'ready') $$,
  '42501', null, 'nor can anyone without an account'
);
select tests.as_service();
select throws_ok(
  'select * from private.push_tickets', '42501', null, 'the server reads tickets only through the functions'
);

-- ---------------------------------------------------------------------------------------------
-- begin_order_alert
-- ---------------------------------------------------------------------------------------------

select is(
  tests.alert('new', 'order_g_a', 'new'), null, 'a new order is not news to the guest who placed it'
);
select is(
  tests.alert('early', 'order_g_a', 'ready'), null, 'an order that is not ready yet is not announced as ready'
);
select is(tests.begun('order_g_a'), 0, 'and neither used up an alert');

select tests.as_postgres();
update public.push_tokens set app_version = '0.5.11' where id = tests.phone('guest-g-token');
update public.orders set status = 'accepted' where id = tests.uid('order_g_a');
select tests.as_service();

select is(
  tests.alert('accepted', 'order_g_a', 'accepted') - 'phones',
  jsonb_build_object(
    'order_id', tests.uid('order_g_a'),
    'status', 'accepted',
    'daily_number', (select daily_number from public.orders where id = tests.uid('order_g_a')),
    'restaurant_name', (select name from public.restaurants where id = tests.uid('rest_a'))
  ),
  'an accepted order answers with what the notification says'
);
select is(
  (select alert -> 'phones' from alerts where name = 'accepted'),
  jsonb_build_array(jsonb_build_object(
    'id', tests.phone('guest-g-token'),
    'token', 'ExponentPushToken[guest-g-token]',
    'platform', 'android',
    'app_version', '0.5.11',
    'pager', true
  )),
  'and with the guest''s own phone, nobody else''s'
);
select is(
  tests.alert('twice', 'order_g_a', 'accepted'), null, 'a second try gets nothing: the guest is told once'
);

-- Two phones more, one of them signed out, and then a crowd.
select tests.as_postgres();
insert into public.push_tokens (user_id, expo_push_token, platform, last_seen_at, disabled_at) values
  (tests.uid('guest_g'), 'ExponentPushToken[guest-g-tablet]', 'ios', now() - interval '3 days', null),
  (tests.uid('guest_g'), 'ExponentPushToken[guest-g-old-phone]', 'ios', now(), now());
update public.orders set status = 'ready' where id = tests.uid('order_g_a');
select tests.as_service();
select is(
  tests.alert('ready', 'order_g_a', 'ready') #>> '{phones,0,token}', 'ExponentPushToken[guest-g-token]',
  'the next step is told too, to the phone used last first'
);
select is(
  (select jsonb_array_length(alert -> 'phones') from alerts where name = 'ready'), 2,
  'on every phone of the account that is still registered'
);
select is(
  tests.alert('late', 'order_g_a', 'accepted'), null, 'a step the order has left is not told any more'
);
select is(tests.begun('order_g_a'), 2, 'one alert was begun per step');

select is(
  public.begin_order_alert(gen_random_uuid(), 'ready'), null, 'an order that does not exist has no phones'
);
select is(
  public.begin_order_alert(tests.uid('order_g_a'), null), null, 'nor does a missing step'
);

select tests.as_postgres();
insert into public.push_tokens (user_id, expo_push_token, platform, last_seen_at)
select tests.uid('guest_h'), 'ExponentPushToken[guest-h-many-' || n || ']', 'ios', now() - make_interval(hours => n)
from generate_series(1, 12) n;
update public.orders set status = 'cancelled', cancel_reason = 'Sold out' where id = tests.uid('order_h_b');
select tests.as_service();
select is(
  jsonb_array_length(tests.alert('cancelled', 'order_h_b', 'cancelled') -> 'phones'), 10,
  'a cancelled order is told, to ten phones at most'
);
select ok(
  (select alert::text not like '%Sold out%' from alerts where name = 'cancelled'),
  'without the reason, which staff typed: the app shows it'
);

-- No phone, then one; and an order whose account is gone.
select tests.as_postgres();
insert into public.orders (id, restaurant_id, user_id, table_label, channel, subtotal_cents, currency,
  idempotency_key)
values
  (tests.uid('order_no_phone'), tests.uid('rest_a'), tests.uid('anon_x'), '3', 'web', 1500, 'CAD', 'idem-key-no-phone'),
  (tests.uid('order_no_user'), tests.uid('rest_a'), null, '3', 'web', 1500, 'CAD', 'idem-key-no-user');
update public.orders set status = 'accepted'
where id in (tests.uid('order_no_phone'), tests.uid('order_no_user'));
select tests.as_service();
select is(
  tests.alert('no_phone', 'order_no_phone', 'accepted'), null, 'a guest without the app has no phone to tell'
);
select is(tests.begun('order_no_phone'), 0, 'which does not count as told');
select is(
  tests.alert('no_user', 'order_no_user', 'accepted'), null, 'an order whose account was deleted tells nobody'
);

-- ---------------------------------------------------------------------------------------------
-- Tickets and receipts
-- ---------------------------------------------------------------------------------------------

select lives_ok(
  $$
    select public.record_push_tickets(
      jsonb_build_array(
        jsonb_build_object('ticket_id', 'ticket-phone', 'push_token_id', tests.phone('guest-g-token')),
        jsonb_build_object('ticket_id', 'ticket-tablet', 'push_token_id', tests.phone('guest-g-tablet')),
        jsonb_build_object('ticket_id', 'ticket-gone', 'push_token_id', gen_random_uuid())
      ),
      array[tests.phone('guest-h-many-1')]
    )
  $$,
  'tickets are kept, and one for a phone that is gone is passed over'
);
select ok(not tests.phone_is_on('guest-h-many-1'), 'a phone Expo refused is not told again');
select ok(tests.phone_is_on('guest-h-many-2'), 'the others stay on');
select is(public.get_due_push_tickets(), '{}', 'receipts are not asked for in the first 15 minutes');

select tests.as_postgres();
select is(
  (select array_agg(ticket_id order by ticket_id) from private.push_tickets),
  array['ticket-phone', 'ticket-tablet'],
  'each ticket is there once'
);
update private.push_tickets set sent_at = now() - interval '20 minutes' where ticket_id = 'ticket-phone';
update private.push_tickets set sent_at = now() - interval '16 minutes' where ticket_id = 'ticket-tablet';
insert into private.push_tickets (ticket_id, push_token_id, sent_at)
values ('ticket-forgotten', tests.phone('guest-h-many-2'), now() - interval '26 hours');
select tests.as_service();
select is(
  public.get_due_push_tickets(), array['ticket-phone', 'ticket-tablet'],
  'then they are, oldest first, without the ones Expo no longer keeps'
);

-- guest-g-token was registered again after its notification (last_seen_at is now); the tablet
-- was last opened days before.
select lives_ok(
  $$ select public.finish_push_tickets(
    array['ticket-phone', 'ticket-tablet'], array['ticket-phone', 'ticket-tablet']
  ) $$,
  'receipts that say the app is gone'
);
select ok(not tests.phone_is_on('guest-g-tablet'), 'turn the phone off');
select ok(
  tests.phone_is_on('guest-g-token'), 'unless the app was opened on it since the notification was sent'
);
select is(public.get_due_push_tickets(), '{}', 'and the tickets are done');

select tests.as_postgres();
delete from public.push_tokens where user_id = tests.uid('guest_g');
select is(
  (select count(*)::int from private.push_tickets), 0, 'nothing is kept about a phone that is deleted'
);

select * from finish();
rollback;
