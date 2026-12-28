-- Deleting an account: who may, when it waits, that nothing of the person is left anywhere, and
-- that restaurants and everybody else keep what is theirs.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(63);

-- ---------------------------------------------------------------------------------------------
-- Gita leaves. She used all there is: Google, the app, an order before signing in, a group with
-- Hari, a bill, a rating, the menu chat, and a reward she used and one she did not.
-- ---------------------------------------------------------------------------------------------

update public.guests
set email = 'gita@example.test', birthday_month = 6, birthday_day = 1, dietary_prefs = '{vegan}'
where id = tests.uid('guest_g');
insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
values (tests.uid('google_g'), 'google-g', tests.uid('guest_g'),
  '{"sub":"google-g","email":"gita@example.test","email_verified":true,"full_name":"Gita Test"}',
  'google', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at)
values (tests.uid('session_g'), tests.uid('guest_g'), now(), now());
insert into auth.flow_state (id, user_id, code_challenge_method, code_challenge, provider_type,
  provider_access_token, authentication_method, created_at, updated_at)
values (tests.uid('flow_g'), tests.uid('guest_g'), 's256', 'challenge', 'google', 'token', 'oauth',
  now(), now());
insert into auth.audit_log_entries (instance_id, id, payload, created_at)
values (null, tests.uid('log_g'), json_build_object('actor_id', tests.uid('guest_g'),
  'actor_username', '14165550101', 'action', 'login'), now()),
  (null, tests.uid('log_h'), json_build_object('actor_id', tests.uid('guest_h'),
  'actor_username', '14165550102', 'action', 'login'), now());

-- Before signing in she used the app without an account, and one order stayed behind there.
insert into public.merge_tickets (token_hash, from_user_id, created_at, expires_at, redeemed_at,
  redeemed_by)
values (repeat('a', 64), tests.uid('anon_x'), now(), now() + interval '10 minutes', now(),
  tests.uid('guest_g'));
insert into public.orders (id, restaurant_id, user_id, channel, status, notes, subtotal_cents,
  currency, idempotency_key)
values (tests.uid('order_before'), tests.uid('rest_b'), tests.uid('anon_x'), 'app', 'new',
  'leaving-note before', 900, 'CAD', 'idem-key-before');

-- Words typed everywhere there is room for them.
update public.orders set notes = 'leaving-note order' where id = tests.uid('order_g_a');
update public.order_items set notes = 'leaving-note dish' where order_id = tests.uid('order_g_a');
update public.ratings
set comment = 'leaving-note stars', private_feedback = 'leaving-note private'
where order_id = tests.uid('order_g_a');
update public.chat_messages set content = 'leaving-note chat'
where session_id = tests.uid('chat_g_a') and role = 'user';

-- A used reward, with the staff's log of it, paid for with points; and the account's code.
update public.rewards
set status = 'redeemed', redeemed_at = now(), redeemed_by_staff_id = tests.uid('staff_a')
where id = tests.uid('reward_guest_g_rest_a');
insert into public.redemption_attempts (id, restaurant_id, code_tried, result, reward_id, staff_id)
values (tests.uid('attempt_g'), tests.uid('rest_a'), 'ABC234', 'redeemed',
  tests.uid('reward_guest_g_rest_a'), tests.uid('staff_a'));
insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot,
  points_spent, request_id)
values (tests.uid('reward_g_waiting'), tests.uid('offer_a'), tests.uid('guest_g'),
  tests.uid('rest_a'), 'KMN234', now() + interval '14 days', '{}', 5, tests.uid('buy_g'));
insert into public.points_ledger (guest_id, restaurant_id, delta, reason, reward_id, created_by)
values (tests.uid('guest_g'), tests.uid('rest_a'), -5, 'redeem', tests.uid('reward_g_waiting'),
  tests.uid('guest_g'));
insert into private.account_codes (guest_id, code) values (tests.uid('guest_g'), 'GTTT2345');
insert into private.visit_days (restaurant_id, guest_id, day, returning_guest)
values (tests.uid('rest_a'), tests.uid('guest_g'), current_date, false);
insert into private.push_tickets (ticket_id, push_token_id, sent_at)
select 'ticket-g', t.id, now() from public.push_tokens t where t.user_id = tests.uid('guest_g');
update public.referrals set referred_guest_id = tests.uid('guest_g')
where referrer_guest_id = tests.uid('guest_h');
insert into public.consents (guest_id, channel, granted, wording_version, wording_text_hash, source, ip,
  user_agent)
values (tests.uid('guest_g'), 'push', true, 'push-2026-12', repeat('b', 64), 'app_push_primer',
  '203.0.113.7', 'leaving-note phone');

-- A table with Hari: Gita is the host, one round was served, and a dish she never sent is left.
insert into private.group_orders (id, restaurant_id, table_label, started_by_guest_id, request_id)
values (tests.uid('group'), tests.uid('rest_a'), '12', tests.uid('guest_g'), tests.uid('group_try'));
insert into private.group_members (id, group_id, restaurant_id, guest_id, status, is_host, seat)
values
  (tests.uid('member_g'), tests.uid('group'), tests.uid('rest_a'), tests.uid('guest_g'), 'in', true, 1),
  (tests.uid('member_h'), tests.uid('group'), tests.uid('rest_a'), tests.uid('guest_h'), 'in', false, 2);
insert into public.orders (id, restaurant_id, guest_id, user_id, channel, status, notes,
  subtotal_cents, currency, idempotency_key, group_id, group_round)
values (tests.uid('round'), tests.uid('rest_a'), tests.uid('guest_g'), tests.uid('guest_g'), 'app',
  'new', 'leaving-note round', 3000, 'CAD', 'idem-key-round', tests.uid('group'), 1);
insert into private.group_round_members (order_id, member_id)
values (tests.uid('round'), tests.uid('member_g')), (tests.uid('round'), tests.uid('member_h'));
insert into public.order_items (order_id, restaurant_id, item_id, name_snapshot, quantity,
  unit_price_cents, line_total_cents, modifiers_snapshot, notes, group_member_id)
values
  (tests.uid('round'), tests.uid('rest_a'), tests.uid('item_a_published'), 'Spaghetti', 1, 1800,
    1800, '[]', 'leaving-note group', tests.uid('member_g')),
  (tests.uid('round'), tests.uid('rest_a'), tests.uid('item_a_published'), 'Spaghetti', 1, 1200,
    1200, '[]', 'extra cheese', tests.uid('member_h'));
insert into private.group_lines (group_id, id, member_id, line)
values (tests.uid('group'), tests.uid('line_g'), tests.uid('member_g'),
  '{"notes":"leaving-note unsent"}');

-- ---------------------------------------------------------------------------------------------
-- Looking for a person: every table there is, by anything that names them
-- ---------------------------------------------------------------------------------------------

create function tests.traces(p_words text[])
returns table (place text, in_rows bigint)
language plpgsql
as $$
declare
  v_table record;
begin
  for v_table in
    select n.nspname, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private', 'auth') and c.relkind = 'r'
    order by 1, 2
  loop
    place := v_table.nspname || '.' || v_table.relname;
    execute format(
      'select count(*) from %I.%I t where exists (select 1 from unnest($1) w where strpos(t::text, w) > 0)',
      v_table.nspname, v_table.relname
    ) into in_rows using p_words;
    if in_rows > 0 then
      return next;
    end if;
  end loop;
end;
$$;

create temporary table gita as
select array[
  tests.uid('guest_g')::text, tests.uid('anon_x')::text, 'Gita', 'gita@example.test', '4165550101',
  'leaving-note', 'GTTT2345'
] as words;
create temporary table hari as
select array[tests.uid('guest_h')::text, '4165550102', 'Hari'] as words;

select is(
  (select array_agg(t.place) from gita g cross join tests.traces(g.words) t),
  array[
    'auth.audit_log_entries', 'auth.flow_state', 'auth.identities', 'auth.sessions', 'auth.users',
    'private.account_codes', 'private.group_lines', 'private.group_members', 'private.group_orders',
    'private.visit_days', 'public.bills', 'public.chat_messages', 'public.chat_sessions',
    'public.consents', 'public.guest_restaurants', 'public.guests', 'public.legal_acceptances',
    'public.merge_tickets', 'public.messages', 'public.order_items', 'public.orders',
    'public.points_ledger', 'public.push_tokens', 'public.ratings', 'public.recent_restaurants',
    'public.referrals', 'public.rewards'
  ],
  'before: she is in all of these places'
);

-- Act as a user who signed in this long ago, with this method (null: no sign-in in the token).
create function tests.signed_in(
  p_user text, p_age interval default '1 minute', p_method text default 'otp',
  p_anonymous boolean default false
)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', tests.uid(p_user), 'role', 'authenticated', 'is_anonymous', p_anonymous,
      'amr', case when p_method is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
        'method', p_method, 'timestamp', extract(epoch from now() - p_age)::bigint
      )) end
    )::text,
    true
  );
end;
$$;
grant execute on function tests.signed_in(text, interval, text, boolean) to anon, authenticated;

create function tests.refused(p_error text)
returns jsonb
language sql
immutable
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;
grant execute on function tests.refused(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok('select public.delete_my_account()', '42501', null, 'nobody signed in: refused');
select throws_ok('select public.get_account_deletion()', '42501', null,
  'nobody signed in: nothing to see');

select tests.signed_in('guest_g', '11 minutes');
select is(public.delete_my_account(), tests.refused('sign_in_again'),
  'a sign-in from eleven minutes ago is not enough');
select tests.signed_in('guest_g', '1 minute', null);
select is(public.delete_my_account(), tests.refused('sign_in_again'),
  'nor a token that does not say when');
select tests.signed_in('guest_g', '1 minute', 'totp');
select is(public.delete_my_account(), tests.refused('sign_in_again'),
  'nor a second step without a sign-in');
select tests.signed_in('guest_g', '1 minute', 'anonymous', true);
select is(public.delete_my_account(), tests.refused('sign_in_again'),
  'nor a token from before the session became an account');

select tests.signed_in('owner_a', '1 minute', 'oauth');
select is(public.delete_my_account(), tests.refused('restaurant'),
  'whoever owns a restaurant deletes that first');
select is(public.get_account_deletion() ->> 'blocked', 'restaurant', 'and is told so before');
select tests.signed_in('manager_a', '1 minute', 'password');
select is(public.delete_my_account(), tests.refused('restaurant'), 'a manager too');

select tests.as_postgres();
insert into private.team_members (user_id, role, name) values (tests.uid('stranger'), 'owner', 'Sam');
select tests.signed_in('stranger');
select is(public.delete_my_account(), tests.refused('team'), 'somebody on the Abar team: refused');
select tests.as_postgres();
update private.team_members set removed_at = now() where user_id = tests.uid('stranger');
select tests.signed_in('stranger');
select is(
  public.get_account_deletion(),
  '{"has_account":false,"blocked":null,"rewards":0,"restaurants_with_points":0}',
  'a sign-in that never became an account has nothing to lose'
);
select is(public.delete_my_account(), '{"ok":true}', 'and goes all the same');
select tests.as_postgres();
select is_empty(
  $$select 1 from auth.users where id = tests.uid('stranger')$$, 'its sign-in is gone'
);

-- An Orders screen's own sign-in is not an account, paired or not.
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
values (tests.uid('tablet'), 'authenticated', 'authenticated', true, '{}', '{}', now(), now());
update public.devices set auth_user_id = tests.uid('tablet') where id = tests.uid('device_a');
select tests.signed_in('tablet', '1 minute', 'anonymous', true);
select throws_ok('select public.delete_my_account()', '42501', 'An Orders screen is not an account',
  'an Orders screen cannot delete itself');
select tests.as_postgres();
update public.devices set revoked_at = now() where id = tests.uid('device_a');
select tests.signed_in('tablet', '1 minute', 'anonymous', true);
select throws_ok('select public.delete_my_account()', '42501', 'An Orders screen is not an account',
  'nor one that was signed out: its row says who redeemed what');

-- ---------------------------------------------------------------------------------------------
-- When it waits
-- ---------------------------------------------------------------------------------------------

select tests.signed_in('guest_g');
select is(public.delete_my_account(), tests.refused('order_open'),
  'with an order in the kitchen, it waits');
select tests.as_postgres();
update public.orders set status = 'accepted'
where id in (tests.uid('order_g_a'), tests.uid('round'), tests.uid('order_before'));
update public.orders set status = 'preparing'
where id in (tests.uid('order_g_a'), tests.uid('round'));
select tests.signed_in('guest_g');
select is(public.get_account_deletion() ->> 'blocked', 'order_open', 'while it is prepared too');
select tests.as_postgres();
update public.orders set status = 'ready'
where id in (tests.uid('order_g_a'), tests.uid('round'));
update public.orders set status = 'served'
where id in (tests.uid('order_g_a'), tests.uid('round'));
select tests.signed_in('guest_g');
select is(public.get_account_deletion() ->> 'blocked', 'order_open',
  'and with one placed before signing in');

-- That one was never closed by the staff. A day later it holds nobody up.
select tests.as_postgres();
alter table public.orders disable trigger orders_check_change;
update public.orders set created_at = now() - interval '25 hours'
where id = tests.uid('order_before');
alter table public.orders enable trigger orders_check_change;

select tests.signed_in('guest_g');
select is(public.delete_my_account(), tests.refused('group_open'), 'in a group, it waits');
select tests.as_postgres();
update private.group_members set is_host = false, status = 'left' where id = tests.uid('member_g');
select tests.signed_in('guest_g');
select is(public.delete_my_account(), tests.refused('group_open'),
  'out of the group, but with a dish on a bill that is still open: it waits');
select tests.as_postgres();
update private.group_orders set cleared_at = now(), closed_at = now() where id = tests.uid('group');

select is(
  (select jsonb_object_agg(b.place, b.in_rows) from gita g cross join tests.traces(g.words) b)
    ->> 'public.guests',
  '1',
  'all those refusals changed nothing'
);

-- ---------------------------------------------------------------------------------------------
-- What there is to lose
-- ---------------------------------------------------------------------------------------------

select tests.signed_in('guest_g');
select is(
  public.get_account_deletion(),
  '{"has_account":true,"blocked":null,"rewards":1,"restaurants_with_points":1}',
  'one reward that waits, and points at one restaurant'
);
select tests.signed_in('guest_g', '2 days');
select is(public.get_account_deletion() ->> 'has_account', 'true',
  'looking takes no fresh sign-in');

-- ---------------------------------------------------------------------------------------------
-- Gone
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
create temporary table numbers_before as
select o.restaurant_id, count(*) as orders, sum(o.subtotal_cents) as cents
from public.orders o group by 1;
create temporary table hari_before as
select t.* from hari h cross join tests.traces(h.words) t;
create temporary table told_before as select count(*) as n from realtime.messages;

select tests.signed_in('guest_g');
select is(public.delete_my_account(), '{"ok":true}', 'with a code typed a minute ago, it goes');
select throws_ok('select public.delete_my_account()', '42501', 'Not signed in',
  'her token is good for nothing now');
select throws_ok('select public.get_account_deletion()', '42501', 'Not signed in',
  'nor to look');
select is(private.my_guest_id(), null, 'there is no guest behind it');

select tests.as_postgres();
select is(
  (select array_agg(t.place || ' ' || t.in_rows) from gita g cross join tests.traces(g.words) t),
  null,
  'after: no table holds her number, name, email, ids or a word she typed'
);
select results_eq(
  'select t.place, t.in_rows from hari h cross join tests.traces(h.words) t',
  'select place, in_rows from hari_before',
  'everything of Hari''s is where it was'
);
select is((select count(*) from realtime.messages), (select n from told_before),
  'no screen and no phone hears of old orders');

-- ---------------------------------------------------------------------------------------------
-- What stays
-- ---------------------------------------------------------------------------------------------

select results_eq(
  'select o.restaurant_id, count(*), sum(o.subtotal_cents) from public.orders o group by 1 order by 1',
  'select * from numbers_before order by 1',
  'restaurants keep every order and its price'
);
select is(
  (select jsonb_build_object('status', o.status, 'guest', o.guest_id, 'user', o.user_id,
      'notes', o.notes, 'table', o.table_label)
   from public.orders o where o.id = tests.uid('order_g_a')),
  '{"status":"served","guest":null,"user":null,"notes":null,"table":"12"}',
  'an order without the person'
);
select is(
  (select count(*)::int from public.order_items where order_id = tests.uid('order_g_a')), 1,
  'with its dishes'
);
select is(
  (select count(*)::int from public.order_events
   where order_id = tests.uid('order_g_a') and actor_user_id is null),
  (select count(*)::int from public.order_events where order_id = tests.uid('order_g_a')),
  'and its history, without who placed it'
);
select is(
  (select array_agg(amount_cents) from public.bills
   where restaurant_id = tests.uid('rest_a') and guest_id is null),
  array[100],
  'the bill stays'
);
select is(
  (select jsonb_build_object('stars', r.stars, 'comment', r.comment, 'private', r.private_feedback)
   from public.ratings r where r.order_id = tests.uid('order_g_a')),
  '{"stars":5,"comment":null,"private":null}',
  'the stars stay, the words go'
);
select is(
  (select jsonb_build_object('result', a.result, 'reward', a.reward_id)
   from public.redemption_attempts a where a.id = tests.uid('attempt_g')),
  '{"result":"redeemed","reward":null}',
  'the staff''s log still says that something was redeemed'
);
select is(
  (select array_agg(i.notes order by i.notes) from public.order_items i
   where i.order_id = tests.uid('round')),
  array['extra cheese', null],
  'in the group''s round, Hari''s note stays and hers goes'
);
select is(
  (select count(*)::int from auth.audit_log_entries), 1, 'Hari''s sign-ins stay in the log'
);
select is(
  (select count(*)::int from public.referrals where referrer_guest_id = tests.uid('guest_h')), 1,
  'Hari''s referral stays, without whom it brought'
);

-- The restaurant's pages still read.
select tests.signed_in('owner_a');
select is(
  public.get_restaurant_numbers(tests.uid('rest_a'), 7) -> 'now' ->> 'order_cents', '5000',
  'the restaurant''s sales are what they were'
);
select is(
  (select jsonb_build_object('reward', e -> 'reward', 'guest', e -> 'guest_first_name',
      'staff', e -> 'staff_name')
   from jsonb_array_elements(public.get_staff(tests.uid('rest_a')) -> 'activity') e
   where e ->> 'id' = tests.uid('attempt_g')::text),
  '{"reward":null,"guest":null,"staff":"Server A"}',
  'the staff page shows who redeemed it, and no more'
);
select tests.signed_in('guest_h');
select is(
  (select jsonb_agg(m -> 'first_name' order by m -> 'seat')
   from jsonb_array_elements(public.get_my_order(tests.uid('round')) -> 'group' -> 'members') m),
  '[null,"Hari"]',
  'Hari still sees their round, with a place where she sat'
);

-- ---------------------------------------------------------------------------------------------
-- The guard on what never changes is back, and the number is free
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select throws_ok(
  $$delete from public.consents where guest_id = tests.uid('guest_h')$$, '42501',
  'consents is append-only', 'consents cannot be deleted again'
);
select throws_ok(
  $$update public.order_events set note = 'x'$$, '42501', 'order_events is append-only',
  'nor an order''s history'
);
select is(
  (select count(*)::int from realtime.messages m, told_before t
   where m.topic = 'order:' || tests.uid('order_h_b')::text and m.event = 'UPDATE'), 0,
  'Hari''s order has not moved'
);
update public.orders set status = 'accepted' where id = tests.uid('order_h_b');
select is(
  (select count(*)::int from realtime.messages m
   where m.topic = 'order:' || tests.uid('order_h_b')::text and m.event = 'UPDATE'), 1,
  'and is told as before when it does'
);

insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values (tests.uid('guest_g_again'), 'authenticated', 'authenticated', '14165550101', now(), '{}',
  '{}', now(), now());
select tests.signed_in('guest_g_again');
select lives_ok(
  $$select public.complete_sign_up('Gita', null, 'terms-2026-12', 'privacy-2026-12', 'web_sign_up', null, null)$$,
  'the same number can sign up again'
);
select is(
  (select jsonb_build_object('rewards', public.get_account_deletion() -> 'rewards',
      'points', public.get_account_deletion() -> 'restaurants_with_points')),
  '{"rewards":0,"points":0}',
  'and starts from nothing'
);
select is(public.delete_my_account(), '{"ok":true}', 'and can go again');

-- ---------------------------------------------------------------------------------------------
-- Without an account: what this session did, and nothing else
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
insert into public.orders (id, restaurant_id, user_id, channel, status, notes, subtotal_cents,
  currency, idempotency_key)
values (tests.uid('order_y'), tests.uid('rest_a'), tests.uid('anon_y'), 'web', 'new',
  'by the window', 700, 'CAD', 'idem-key-anon-y');
insert into public.chat_sessions (id, restaurant_id, user_id, message_count)
values (tests.uid('chat_y'), tests.uid('rest_a'), tests.uid('anon_y'), 1);
insert into public.chat_messages (session_id, role, content)
values (tests.uid('chat_y'), 'user', 'Anything spicy?');
insert into public.push_tokens (user_id, expo_push_token, platform)
values (tests.uid('anon_y'), 'ExponentPushToken[anon-y-token]', 'ios');
create temporary table others_before as
select (select count(*) from public.chat_sessions) as chats, (select count(*) from public.guests) as guests,
  (select count(*) from auth.users) as users;

select tests.signed_in('anon_y', '1 day', 'anonymous', true);
select throws_ok('select public.get_account_deletion()', '42501', null,
  'without an account there is none to look at');
select is(public.delete_my_account(), tests.refused('order_open'), 'their open order holds it up too');
select tests.as_postgres();
update public.orders set status = 'cancelled' where id = tests.uid('order_y');
select tests.signed_in('anon_y', '1 day', 'anonymous', true);
select is(public.delete_my_account(), '{"ok":true}', 'then it goes, with no sign-in to repeat');
select tests.as_postgres();
select is_empty(
  $$select * from tests.traces(array[tests.uid('anon_y')::text, 'by the window', 'Anything spicy?'])$$,
  'and nothing of it is left'
);
select is(
  (select jsonb_build_object('chats', b.chats - (select count(*) from public.chat_sessions),
      'guests', b.guests - (select count(*) from public.guests),
      'users', b.users - (select count(*) from auth.users))
   from others_before b),
  '{"chats":1,"guests":0,"users":1}',
  'and nobody else is touched'
);

-- A Google sign-in that could not be linked goes with the account that took it over; one with an
-- account of its own never does.
insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at)
values (tests.uid('google_left'), 'authenticated', 'authenticated', 'hari@example.test', '{}', '{}',
  now(), now());
insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
values (tests.uid('google_h'), 'google-h', tests.uid('google_left'),
  '{"sub":"google-h","email":"hari@example.test"}', 'google', now(), now());
insert into public.merge_tickets (token_hash, from_user_id, created_at, expires_at, redeemed_at,
  redeemed_by)
values
  (repeat('c', 64), tests.uid('google_left'), now(), now() + interval '10 minutes', now(),
    tests.uid('guest_h')),
  (repeat('d', 64), tests.uid('owner_d'), now(), now() + interval '10 minutes', now(),
    tests.uid('guest_h')),
  (repeat('e', 64), tests.uid('tablet'), now(), now() + interval '10 minutes', now(),
    tests.uid('guest_h'));
select is(
  (select array_agg(u order by u) from unnest(private.account_user_ids(tests.uid('guest_h'))) u),
  (select array_agg(u order by u) from unnest(array[tests.uid('guest_h'), tests.uid('google_left')]) u),
  'the account and the Google sign-in left behind, not another account and not a tablet'
);

select ok(
  not has_function_privilege('authenticated', 'private.account_user_ids(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.account_deletion_blocked(uuid[], uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.erase_account(uuid)', 'execute')
    and not has_function_privilege('service_role', 'private.erase_account(uuid)', 'execute')
    and not has_function_privilege('service_role', 'public.delete_my_account()', 'execute'),
  'nobody can ask about, or delete, somebody else''s account'
);

-- By hand, for somebody who lost their number and wrote to us (RUNBOOK, "Deleting an account").
select is(
  private.erase_account(tests.uid('owner_d')), 'restaurant',
  'the team cannot erase somebody who runs a restaurant either'
);
select is(
  private.erase_account(tests.uid('guest_h')), 'order_open',
  'nor somebody the kitchen is cooking for'
);
update public.orders set status = 'cancelled'
where guest_id = (select id from public.guests where user_id = tests.uid('guest_h'))
  and status in ('new', 'accepted', 'preparing', 'ready');
select is(private.erase_account(tests.uid('guest_h')), null, 'the team erases an account on request');
select is_empty(
  $$select * from tests.traces(array[tests.uid('guest_h')::text, tests.uid('google_left')::text])$$,
  'with everything the page erases'
);
select throws_ok(
  $$select private.erase_account(tests.uid('guest_h'))$$, 'P0002', 'No such account',
  'and only once'
);

select * from finish();
rollback;
