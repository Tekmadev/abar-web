-- App sign-in support: consent wordings, push tokens, guest profiles from a verified phone,
-- consent changes from settings and the push primer, and merge tickets that move an anonymous
-- session's things to the account it signs in to. Allowed and denied cases for each, as anon,
-- an anonymous session, a guest, another guest and the service role.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(108);

-- More people for this file (fictional 555-01xx numbers, stored without the plus like Supabase
-- Auth does): a diner who confirmed a phone but has no guest profile yet, one who never entered
-- the code, and one whose stored number is not E.164.
insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values
  (tests.uid('new_diner'), 'authenticated', 'authenticated', '14165550120', now(), '{}', '{}',
    now(), now()),
  (tests.uid('unconfirmed'), 'authenticated', 'authenticated', '14165550121', null, '{}', '{}',
    now(), now()),
  (tests.uid('odd_phone'), 'authenticated', 'authenticated', '0165550122', now(), '{}', '{}',
    now(), now());

-- Values the functions return, kept for later checks.
create temporary table kept (name text primary key, value text not null);
grant select, insert on kept to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- consent_wordings
-- ---------------------------------------------------------------------------------------------

select is(
  (select body_sha256 from public.consent_wordings where version = 'push-2026-12'),
  '550dffc47bcfc62cff829a7e1f8e2f8eba0d9b6ac7ccaca6ba1b7ca9c450e9f9',
  'the database stores the push-2026-12 hash that CONSENT_WORDINGS.push.sha256 holds'
);
select is(
  (select channel::text || ' ' || locale from public.consent_wordings where version = 'push-2026-12'),
  'push en',
  'push-2026-12 is the English push statement'
);
select ok(
  (select body like 'Abar may send notifications %' and body like '% in your phone''s settings.'
   from public.consent_wordings where version = 'push-2026-12'),
  'the statement is stored whole, apostrophe included'
);
select throws_ok(
  $$insert into public.consent_wordings (version, channel, locale, body, body_sha256)
    values ('push-test', 'push', 'en', U&'Caf\00E9 news', repeat('0', 64))$$,
  '23514', null, 'a wording whose hash does not match its text is refused'
);
select lives_ok(
  $$insert into public.consent_wordings (version, channel, locale, body, body_sha256)
    values ('push-test', 'push', 'en', U&'Caf\00E9 news',
      'ff63f2801feabdf896dcaeb09f72d8aa65e3155aace8d23a9312edb0c581acbd')$$,
  'a new version is accepted with the SHA-256 of its UTF-8 text'
);
select throws_ok(
  $$update public.consent_wordings set body = 'Something else' where version = 'push-2026-12'$$,
  '42501', 'consent_wordings is append-only', 'a published wording cannot be edited in place'
);
select throws_ok(
  $$delete from public.consent_wordings where version = 'push-2026-12'$$,
  '42501', 'consent_wordings is append-only', 'a published wording cannot be deleted'
);

select tests.as_service();
select is(
  (select count(*)::int from public.consent_wordings where version = 'push-2026-12'),
  1, 'server code reads the wordings'
);
select throws_ok(
  $$insert into public.consent_wordings (version, channel, locale, body, body_sha256)
    values ('push-server', 'push', 'en', U&'Caf\00E9 news',
      'ff63f2801feabdf896dcaeb09f72d8aa65e3155aace8d23a9312edb0c581acbd')$$,
  '42501', null, 'server code cannot add a wording (migrations do)'
);
select throws_ok(
  $$update public.consent_wordings set locale = 'fr' where version = 'push-2026-12'$$,
  '42501', null, 'server code cannot change a wording'
);

select tests.as_anon();
select throws_ok(
  $$select * from public.consent_wordings$$,
  '42501', null, 'anon cannot read the wordings table'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select * from public.consent_wordings$$,
  '42501', null, 'signed-in clients cannot read the wordings table either (they send only the version)'
);

-- ---------------------------------------------------------------------------------------------
-- register_push_token and unregister_push_token
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-1]', 'ios', '1.0.0')$$,
  '42501', null, 'without signing in, a push token cannot be registered'
);

select tests.authenticate_as_anonymous('anon_x');
select lives_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-1]', 'ios', ' 1.0.0 ')$$,
  'an anonymous session registers its phone''s push token'
);
select is(
  (select user_id::text || ' ' || platform || ' ' || app_version from public.push_tokens),
  tests.uid('anon_x')::text || ' ios 1.0.0',
  'the anonymous session sees its own token, with the platform and the trimmed app version'
);
select throws_ok(
  $$select public.register_push_token('not-a-token', 'ios', null)$$,
  '22023', 'Malformed Expo push token', 'a malformed token is refused'
);
select throws_ok(
  $$select public.register_push_token(null, 'ios', null)$$,
  '22023', 'Malformed Expo push token', 'a missing token is refused'
);
select throws_ok(
  $$select public.register_push_token('ExponentPushToken[' || repeat('a', 200) || ']', 'ios', null)$$,
  '22023', 'Malformed Expo push token', 'an oversized token is refused'
);
select throws_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-1]', null, null)$$,
  '22023', 'Platform is required', 'a token needs its platform'
);
select throws_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-1]', 'ios', repeat('9', 41))$$,
  '22023', 'App version is longer than 40 characters', 'an app version over 40 characters is refused'
);

select tests.as_anon();
select lives_ok(
  $$select public.unregister_push_token('ExponentPushToken[anon-x-phone-1]')$$,
  'a signed-out app disables its token: knowing the token is the proof'
);
select tests.as_postgres();
select ok(
  (select disabled_at is not null and user_id = tests.uid('anon_x')
   from public.push_tokens where expo_push_token = 'ExponentPushToken[anon-x-phone-1]'),
  'the token is disabled, not deleted'
);
select tests.as_anon();
select lives_ok(
  $$select public.unregister_push_token('ExponentPushToken[nobody-has-this-one]')$$,
  'unregistering an unknown token is a quiet no-op'
);
select throws_ok(
  $$select public.unregister_push_token('ExponentPushToken[]')$$,
  '22023', 'Malformed Expo push token', 'unregistering a malformed token is a clear error'
);
select throws_ok(
  $$select public.unregister_push_token(null)$$,
  '22023', 'Malformed Expo push token', 'unregistering without a token is a clear error'
);

select tests.authenticate_as('guest_g');
select lives_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-1]', 'android', '1.1.0')$$,
  'guest G signs in on the same phone and registers its token'
);
select tests.as_postgres();
select is(
  (select user_id from public.push_tokens where expo_push_token = 'ExponentPushToken[anon-x-phone-1]'),
  tests.uid('guest_g'),
  'the token moves to guest G'
);
select ok(
  (select disabled_at is null and platform = 'android' and app_version = '1.1.0'
   from public.push_tokens where expo_push_token = 'ExponentPushToken[anon-x-phone-1]'),
  'registering again enables the token and records the latest platform and app version'
);

select tests.authenticate_as_anonymous('anon_x');
select is(
  (select count(*)::int from public.push_tokens), 0,
  'the anonymous session no longer sees the token'
);

select tests.authenticate_as('guest_g');
select lives_ok(
  $$select public.unregister_push_token('ExponentPushToken[anon-x-phone-1]')$$,
  'guest G turns their token off'
);
select tests.as_postgres();
select ok(
  (select disabled_at is not null
   from public.push_tokens where expo_push_token = 'ExponentPushToken[anon-x-phone-1]'),
  'the owner''s token is disabled'
);

select tests.as_service();
select throws_ok(
  $$select public.register_push_token('ExponentPushToken[service-role-1]', 'ios', null)$$,
  '42501', null, 'the service role does not register tokens (there is no signed-in caller)'
);

-- ---------------------------------------------------------------------------------------------
-- ensure_guest
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', null, 'without signing in there is no guest profile'
);

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot create a guest profile'
);

select tests.authenticate_as('anon_x');
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', 'Not available to an anonymous session',
  'the account''s own anonymous flag is checked, not only the token'
);

select tests.authenticate_as('unconfirmed');
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', 'Phone number not confirmed', 'a phone number whose code was never entered is refused'
);

select tests.authenticate_as('stranger');
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', 'Phone number not confirmed', 'an account without a phone number is refused'
);

select tests.authenticate_as('odd_phone');
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '22023', 'The account phone number is not a valid E.164 number',
  'a stored number that is not E.164 is refused'
);

select tests.authenticate_as('new_diner');
select throws_ok(
  $$select public.ensure_guest('   ')$$,
  '22023', 'First name must be 1 to 60 characters', 'a blank first name is refused'
);
select throws_ok(
  $$select public.ensure_guest(repeat('a', 61))$$,
  '22023', 'First name must be 1 to 60 characters', 'a first name over 60 characters is refused'
);
select throws_ok(
  $$select public.ensure_guest(null)$$,
  '22023', 'First name must be 1 to 60 characters', 'a missing first name is refused'
);
select throws_ok(
  $$select public.ensure_guest(E'Nia\nX')$$,
  '22023', 'First name must be 1 to 60 characters', 'a first name with a line break is refused'
);
select lives_ok(
  $$insert into kept values ('new_diner_guest', public.ensure_guest('  Nia  ')::text)$$,
  'a diner with a confirmed phone gets a guest profile'
);
select is(
  (select first_name || ' ' || phone_e164 from public.guests),
  'Nia +14165550120',
  'the profile has the trimmed first name and the verified number with its plus'
);
select is(
  public.ensure_guest('Somebody Else')::text,
  (select value from kept where name = 'new_diner_guest'),
  'calling again returns the same guest'
);
select is(
  (select first_name from public.guests), 'Nia',
  'and leaves the profile as it was'
);

select tests.authenticate_as('guest_g');
select is(
  public.ensure_guest(null), tests.uid('guest_g'),
  'an existing guest gets their id back, with or without a name'
);

select tests.as_service();
select throws_ok(
  $$select public.ensure_guest('Nia')$$,
  '42501', null, 'the service role cannot call ensure_guest'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.guests where user_id = tests.uid('new_diner')),
  1, 'one guest profile per account'
);

-- ---------------------------------------------------------------------------------------------
-- update_consent
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')$$,
  '42501', null, 'without signing in, consent cannot be recorded'
);

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot record consent'
);

select tests.authenticate_as_anonymous('guest_g');
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')$$,
  '42501', 'Not available to an anonymous session',
  'a token that says anonymous is refused, even for an account with a phone'
);

select tests.authenticate_as('stranger');
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')$$,
  '42501', 'No guest profile for this account',
  'a signed-in account without a guest profile cannot record consent'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.update_consent(null, 'sms', true, 'push-2026-12', 'app_settings')$$,
  '22023', 'Consent wording push-2026-12 is for push, not sms',
  'the wording must be for the same channel'
);
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-1999-01', 'app_settings')$$,
  '22023', 'Unknown consent wording version: push-1999-01', 'an unknown wording version is refused'
);
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'admin')$$,
  '22023', 'Consent source admin is not allowed here', 'admin changes are not for clients'
);
select throws_ok(
  $$select public.update_consent(null, 'sms', false, 'push-2026-12', 'sms_stop')$$,
  '22023', 'Consent source sms_stop is not allowed here', 'a client cannot pose as a STOP reply'
);
select throws_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'push', true, 'push-2026-12', 'app_claim')$$,
  '22023', 'Consent source app_claim is not allowed here', 'claim consent comes from the claim flow'
);
select throws_ok(
  $$select public.update_consent(tests.uid('rest_b'), 'push', true, 'push-2026-12', 'app_settings')$$,
  '42501', 'No relationship with this restaurant',
  'guest G cannot record consent for a restaurant they never visited'
);
select throws_ok(
  $$select public.update_consent(tests.uid('no_such_restaurant'), 'push', true, 'push-2026-12', 'app_settings')$$,
  '42501', 'No relationship with this restaurant', 'an unknown restaurant gets the same answer'
);
select lives_ok(
  $$insert into kept values (
    'primer', public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')::text
  )$$,
  'guest G turns on push for Abar from the primer'
);
select is(
  (select wording_text_hash from public.consents where id = (select value::uuid from kept where name = 'primer')),
  '550dffc47bcfc62cff829a7e1f8e2f8eba0d9b6ac7ccaca6ba1b7ca9c450e9f9',
  'the consent records the wording''s stored hash; the client never sends one'
);
select ok(
  (select guest_id = tests.uid('guest_g') and restaurant_id is null and channel = 'push' and granted
     and wording_version = 'push-2026-12' and source::text = 'app_push_primer'
   from public.consents where id = (select value::uuid from kept where name = 'primer')),
  'the row is Abar-wide, for push, granted, with the version and the primer as its source'
);
select lives_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'push', false, 'push-2026-12', 'app_settings')$$,
  'guest G turns push off for restaurant A in Profile'
);
select is(
  (select granted from public.current_consents
   where restaurant_id = tests.uid('rest_a') and channel = 'push'),
  false, 'current_consents shows the latest choice for restaurant A'
);
select lives_ok(
  $$select public.update_consent(null, 'push', false, 'push-2026-12', 'web_settings')$$,
  'web settings record consent the same way'
);
select is(
  (select count(*)::int from public.consents where channel = 'push'),
  3, 'every change is appended; nothing is overwritten'
);

select tests.authenticate_as('guest_h');
select lives_ok(
  $$select public.update_consent(tests.uid('rest_b'), 'push', true, 'push-2026-12', 'app_settings')$$,
  'guest H records consent for a restaurant they visit'
);

select tests.authenticate_as('guest_g');
select is(
  (select count(*)::int from public.consents where guest_id = tests.uid('guest_h')),
  0, 'guest G cannot see guest H''s consent'
);

select tests.as_service();
select throws_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_settings')$$,
  '42501', null, 'the service role cannot call update_consent'
);

-- ---------------------------------------------------------------------------------------------
-- Merge tickets: creating them
-- ---------------------------------------------------------------------------------------------

-- What the anonymous session X owns: an order at A (where guest G is a guest), an order at B
-- (where G is not), an order reusing the idempotency key of G's own order, a chat session at
-- each restaurant and a push token.
select tests.as_postgres();
insert into public.orders (id, restaurant_id, user_id, channel, subtotal_cents, currency,
  idempotency_key)
values
  (tests.uid('order_x_a'), tests.uid('rest_a'), tests.uid('anon_x'), 'app', 1800, 'CAD', 'idem-key-x-a'),
  (tests.uid('order_x_b'), tests.uid('rest_b'), tests.uid('anon_x'), 'app', 1800, 'CAD', 'idem-key-x-b'),
  (tests.uid('order_x_dup'), tests.uid('rest_a'), tests.uid('anon_x'), 'app', 2000, 'CAD', 'idem-key-g-a');
insert into public.chat_sessions (id, restaurant_id, user_id, message_count) values
  (tests.uid('chat_x_a'), tests.uid('rest_a'), tests.uid('anon_x'), 1),
  (tests.uid('chat_x_b'), tests.uid('rest_b'), tests.uid('anon_x'), 1);

select tests.authenticate_as_anonymous('anon_x');
select lives_ok(
  $$select public.register_push_token('ExponentPushToken[anon-x-phone-2]', 'ios')$$,
  'the app version is optional when registering a token'
);

select tests.as_anon();
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', null, 'without signing in there is no merge ticket'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this', 'an account with a phone cannot create a merge ticket'
);

select tests.authenticate_as('anon_y');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this', 'the token must say anonymous, not only the account'
);

select tests.authenticate_as_anonymous('guest_g');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this', 'the account must be anonymous, not only the token'
);

select tests.authenticate_as_anonymous('anon_x');
select lives_ok(
  $$insert into kept select 'ticket_' || n, public.create_merge_ticket() from generate_series(1, 5) n$$,
  'an anonymous session creates five tickets'
);
select is(
  (select count(*)::int from kept where name like 'ticket_%' and value ~ '^[0-9a-f]{64}$'),
  5, 'each token is 64 lowercase hex characters'
);
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '23514', 'Too many open merge tickets', 'a sixth open ticket is refused'
);
select throws_ok(
  $$select * from public.merge_tickets$$,
  '42501', null, 'the anonymous session cannot read merge tickets'
);

select tests.as_postgres();
select is(
  (select count(*)::int
   from public.merge_tickets m
   join kept k on k.name like 'ticket_%'
     and m.token_hash = encode(extensions.digest(k.value, 'sha256'), 'hex')
   where m.from_user_id = tests.uid('anon_x')),
  5, 'each ticket is stored as the SHA-256 of its token'
);
select ok(
  not exists (select 1 from public.merge_tickets m join kept k on m.token_hash = k.value),
  'no token is stored as it is'
);
select ok(
  (select bool_and(expires_at = created_at + interval '10 minutes')
   from public.merge_tickets where from_user_id = tests.uid('anon_x')),
  'tickets expire 10 minutes after they are made'
);

-- Ticket 2 runs out.
update public.merge_tickets
set created_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute'
where token_hash = encode(extensions.digest((select value from kept where name = 'ticket_2'), 'sha256'), 'hex');

select tests.authenticate_as_anonymous('anon_x');
select lives_ok(
  $$insert into kept values ('ticket_6', public.create_merge_ticket())$$,
  'an expired ticket no longer counts toward the five'
);

select tests.as_anon();
select throws_ok(
  $$select * from public.merge_tickets$$,
  '42501', null, 'anon cannot read merge tickets'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select * from public.merge_tickets$$,
  '42501', null, 'a guest cannot read merge tickets'
);

select tests.as_service();
select is(
  (select count(*)::int from public.merge_tickets where from_user_id = tests.uid('anon_x')),
  6, 'server code can read the tickets (for a later cleanup job)'
);
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', null, 'the service role cannot create a merge ticket'
);

-- ---------------------------------------------------------------------------------------------
-- Merge tickets: redeeming them
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_1'))$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot redeem a ticket'
);

select tests.as_anon();
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_1'))$$,
  '42501', null, 'without signing in a ticket cannot be redeemed'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.redeem_merge_ticket('not-a-ticket')$$,
  '22023', 'Malformed merge ticket', 'a malformed token is refused'
);
select throws_ok(
  $$select public.redeem_merge_ticket(null)$$,
  '22023', 'Malformed merge ticket', 'a missing token is refused'
);
select throws_ok(
  $$select public.redeem_merge_ticket(repeat('ab', 32))$$,
  '22023', 'Unknown merge ticket', 'an unknown token is refused'
);
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_2'))$$,
  '23514', 'This merge ticket has expired', 'an expired ticket is refused'
);
select lives_ok(
  $$insert into kept values (
    'summary', public.redeem_merge_ticket((select value from kept where name = 'ticket_1'))::text
  )$$,
  'guest G redeems the anonymous session''s ticket'
);
select is(
  (select value::jsonb from kept where name = 'summary'),
  '{"orders_moved": 2, "orders_skipped": 1, "push_tokens_moved": 1, "chat_sessions_moved": 2, "google_linked": false}'::jsonb,
  'the summary counts what moved and what stayed behind'
);
select is(
  (select count(*)::int from public.orders), 3,
  'guest G now sees their own order and the two that moved'
);
select is(
  (select count(*)::int from public.push_tokens where expo_push_token = 'ExponentPushToken[anon-x-phone-2]'),
  1, 'guest G now sees the anonymous session''s push token'
);

select tests.as_postgres();
select is(
  (select guest_id from public.orders where id = tests.uid('order_x_a')),
  tests.uid('guest_g'),
  'an order at a restaurant guest G visits is linked to their guest profile'
);
select is(
  (select guest_id from public.orders where id = tests.uid('order_x_b')),
  null::uuid,
  'an order at a restaurant guest G never claimed at stays unlinked'
);
select is(
  (select user_id from public.orders where id = tests.uid('order_x_dup')),
  tests.uid('anon_x'),
  'an order whose idempotency key guest G already used stays with the anonymous account'
);
select ok(
  (select user_id = tests.uid('guest_g') and guest_id = tests.uid('guest_g')
   from public.chat_sessions where id = tests.uid('chat_x_a'))
  and (select user_id = tests.uid('guest_g') and guest_id is null
       from public.chat_sessions where id = tests.uid('chat_x_b')),
  'chat sessions move, linked to the guest only where they have a relationship'
);
select ok(
  (select redeemed_at is not null and redeemed_by = tests.uid('guest_g')
   from public.merge_tickets
   where token_hash = encode(extensions.digest((select value from kept where name = 'ticket_1'), 'sha256'), 'hex')),
  'the ticket is marked used, by guest G'
);
select ok(
  exists (select 1 from auth.users where id = tests.uid('anon_x') and is_anonymous),
  'the anonymous account itself stays, for a later cleanup job'
);

select tests.authenticate_as('guest_h');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_1'))$$,
  '23514', 'This merge ticket was already used', 'a ticket works only once'
);

-- Anonymous session Y makes a ticket, then verifies a new number on its own account, so it is no
-- longer anonymous.
select tests.authenticate_as_anonymous('anon_y');
insert into kept values ('ticket_y', public.create_merge_ticket());
select tests.as_postgres();
update auth.users
set is_anonymous = false, phone = '14165550130', phone_confirmed_at = now()
where id = tests.uid('anon_y');

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_y'))$$,
  '23514', 'The account that made this merge ticket is no longer anonymous',
  'a ticket from an account that is no longer anonymous is refused'
);

select tests.authenticate_as('anon_y');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_y'))$$,
  '23514', 'A merge ticket cannot be redeemed by the account that made it',
  'an account cannot redeem its own ticket'
);

select tests.as_service();
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_y'))$$,
  '42501', null, 'the service role cannot redeem a ticket'
);

-- ---------------------------------------------------------------------------------------------
-- rls_auto_enable() (made by a dashboard setting on hosted projects only)
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(
  coalesce(
    not has_function_privilege('anon', to_regprocedure('public.rls_auto_enable()'), 'execute')
      and not has_function_privilege('authenticated', to_regprocedure('public.rls_auto_enable()'), 'execute'),
    true
  ),
  'where the dashboard''s rls_auto_enable() exists, anon and authenticated cannot execute it'
);

select * from finish();
rollback;
