-- Orders, printers, push tokens, automations, messages, ratings and logs: allowed and denied
-- writes, daily order numbers, the order lifecycle and the append-only history.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(30);

-- ---------------------------------------------------------------------------------------------
-- Orders are placed and moved only by server code
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.orders (restaurant_id, user_id, channel, subtotal_cents, currency, idempotency_key)
    values (tests.uid('rest_a'), tests.uid('guest_g'), 'web', 1, 'CAD', 'cheap-order-1')$$,
  '42501', null, 'a diner cannot insert an order (and so cannot set its price)'
);
select throws_ok(
  $$update public.orders set subtotal_cents = 1 where id = tests.uid('order_g_a')$$,
  '42501', null, 'a diner cannot change an order'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.orders set status = 'accepted' where id = tests.uid('order_g_a')$$,
  '42501', null, 'status changes go through the Orders screen function (phase W6)'
);

select tests.as_service();
select is(
  (select daily_number from public.orders where id = tests.uid('order_g_a')),
  1, 'the first order of the day is number 1'
);
select lives_ok(
  $$insert into public.orders (id, restaurant_id, user_id, channel, subtotal_cents, currency, idempotency_key)
    values (tests.uid('order_2_a'), tests.uid('rest_a'), tests.uid('guest_h'), 'app', 1200, 'CAD', 'idem-key-2-a'),
           (tests.uid('order_3_a'), tests.uid('rest_a'), tests.uid('guest_h'), 'app', 1200, 'CAD', 'idem-key-3-a')$$,
  'two more orders at restaurant A'
);
select is(
  (select array_agg(daily_number order by daily_number) from public.orders
   where restaurant_id = tests.uid('rest_a')),
  array[1, 2, 3], 'daily numbers count up per restaurant'
);
select is(
  (select daily_number from public.orders where id = tests.uid('order_h_b')),
  1, 'restaurant B has its own count'
);
select is(
  (select local_date from public.orders where id = tests.uid('order_h_b')),
  (now() at time zone 'America/Vancouver')::date,
  'the order day is the restaurant''s local day'
);
select throws_ok(
  $$insert into public.orders (restaurant_id, user_id, channel, subtotal_cents, currency, idempotency_key)
    values (tests.uid('rest_a'), tests.uid('guest_h'), 'app', 1200, 'CAD', 'idem-key-2-a')$$,
  '23505', null, 'the same idempotency key from the same diner cannot place a second order'
);
select throws_ok(
  $$update public.orders set status = 'served' where id = tests.uid('order_g_a')$$,
  '23514', 'An order cannot go from new to served', 'an order cannot skip to served'
);
select lives_ok(
  $$update public.orders set status = 'accepted' where id = tests.uid('order_g_a')$$,
  'new to accepted'
);
select is(
  (select array_agg(status::text order by seq) from public.order_events where order_id = tests.uid('order_g_a')),
  array['new', 'accepted'], 'each status change is in the order history'
);
select throws_ok(
  $$update public.orders set subtotal_cents = 1 where id = tests.uid('order_g_a')$$,
  '42501', null, 'an order''s price never changes'
);
select lives_ok(
  $$update public.orders set status = 'cancelled', cancel_reason = 'Out of pasta' where id = tests.uid('order_h_b')$$,
  'an order is cancelled with a reason'
);
select is(
  (select note from public.order_events where order_id = tests.uid('order_h_b') and status = 'cancelled'),
  'Out of pasta', 'the reason is in the history'
);
select throws_ok(
  $$update public.orders set status = 'accepted' where id = tests.uid('order_h_b')$$,
  '23514', null, 'a cancelled order stays cancelled'
);
select throws_ok(
  $$delete from public.order_events where order_id = tests.uid('order_g_a')$$,
  '42501', 'order_events is append-only', 'order history cannot be deleted'
);
select throws_ok(
  $$insert into public.order_items (order_id, restaurant_id, name_snapshot, quantity, unit_price_cents, line_total_cents)
    values (tests.uid('order_g_a'), tests.uid('rest_a'), 'Bread', 2, 300, 500)$$,
  '23514', null, 'a line total is always price times quantity'
);

-- ---------------------------------------------------------------------------------------------
-- Printers
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.printers set label = 'Pass' where id = tests.uid('printer_a')$$,
  '42501', null, 'printers are not changed directly'
);
select throws_ok(
  $$update public.printers set label = 'Pass' where id = tests.uid('printer_b')$$,
  '42501', null, 'owner A cannot rename restaurant B''s printer'
);

-- ---------------------------------------------------------------------------------------------
-- Push tokens, automations, messages, ratings, chat logs
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  tests.rows($$delete from public.push_tokens where user_id = tests.uid('guest_h')$$),
  0, 'guest G cannot remove guest H''s push token'
);
select is(
  tests.rows($$delete from public.push_tokens where user_id = tests.uid('guest_g')$$),
  1, 'guest G removes their own push token'
);
select throws_ok(
  $$insert into public.push_tokens (user_id, expo_push_token, platform)
    values (tests.uid('guest_g'), 'ExponentPushToken[another-token]', 'ios')$$,
  '42501', null, 'push tokens are registered through a server function'
);
select throws_ok(
  $$select * from public.chat_messages$$,
  '42501', null, 'a diner cannot read the AI chat logs'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.automations set enabled = false where id = tests.uid('automation_a')$$,
  '42501', null, 'automations are not changed directly'
);
select throws_ok(
  $$update public.automations set enabled = false where id = tests.uid('automation_b')$$,
  '42501', null, 'owner A cannot change restaurant B''s automations'
);
select throws_ok(
  $$update public.messages set status = 'sent'$$,
  '42501', null, 'members cannot change the message outbox'
);
select throws_ok(
  $$update public.ratings set stars = 5$$,
  '42501', null, 'members cannot change ratings'
);

select tests.as_service();
select throws_ok(
  $$update public.audit_log set action = 'offer.forged'$$,
  '42501', 'audit_log is append-only', 'the audit log cannot be rewritten'
);
select throws_ok(
  $$delete from public.redemption_attempts$$,
  '42501', 'redemption_attempts is append-only', 'redemption attempts cannot be deleted'
);

select tests.as_postgres();

select * from finish();
rollback;
