-- The account screen: the email rule (Google's verified email, then a confirmed new email, else
-- the typed one, unconfirmed), the number following a confirmed change, triggers that never block
-- Supabase Auth, get_my_account(), get_my_orders(), and update_consent() refusing a restaurant's
-- wording without its restaurant. Supabase Auth's own writes are played by postgres.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(71);

-- People for this file (fictional; 555-01xx numbers stored without the plus, like Supabase Auth).
-- pia signed up with her phone. gus signed in with Google first, then confirmed his phone.
-- gil did the same. uma has a Google sign-in whose email Google did not verify.
insert into auth.users (id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (tests.uid('pia'), 'authenticated', 'authenticated', null, null, '14165550150', now(),
    '{"provider":"phone","providers":["phone"]}', '{}', now(), now()),
  (tests.uid('gus'), 'authenticated', 'authenticated', 'gus.google@example.test', now(),
    '14165550151', now(), '{"provider":"google","providers":["google","phone"]}', '{}', now(), now()),
  (tests.uid('gil'), 'authenticated', 'authenticated', 'gil.google@example.test', now(),
    '14165550154', now(), '{"provider":"google","providers":["google","phone"]}', '{}', now(), now()),
  (tests.uid('uma'), 'authenticated', 'authenticated', null, null, '14165550152', now(),
    '{"provider":"phone","providers":["phone"]}', '{}', now(), now());

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
values
  (gen_random_uuid(), '14165550150', tests.uid('pia'),
    '{"sub":"14165550150","phone":"14165550150"}', 'phone', now(), now(), now()),
  (gen_random_uuid(), 'google-sub-gus', tests.uid('gus'),
    '{"sub":"google-sub-gus","email":"gus.google@example.test","email_verified":true}', 'google',
    now(), now(), now()),
  (gen_random_uuid(), '14165550151', tests.uid('gus'),
    '{"sub":"14165550151","phone":"14165550151"}', 'phone', now(), now(), now()),
  (gen_random_uuid(), 'google-sub-gil', tests.uid('gil'),
    '{"sub":"google-sub-gil","email":"gil.google@example.test","email_verified":true}', 'google',
    now(), now(), now()),
  (gen_random_uuid(), '14165550152', tests.uid('uma'),
    '{"sub":"14165550152","phone":"14165550152"}', 'phone', now(), now(), now());

-- An older order of guest G that is done, next to G's new order from the shared world.
insert into public.orders (id, restaurant_id, guest_id, user_id, table_id, table_label, channel,
  status, subtotal_cents, currency, idempotency_key, created_at)
values (tests.uid('order_g_old'), tests.uid('rest_a'), tests.uid('guest_g'), tests.uid('guest_g'),
  tests.uid('table_a'), '12', 'app', 'served', 1500, 'CAD', 'idem-key-g-old', now() - interval '1 day');

-- ---------------------------------------------------------------------------------------------
-- Who may write the email
-- ---------------------------------------------------------------------------------------------

select has_column('public', 'guests', 'email_confirmed_at', 'guests know when their email was confirmed');
select ok(
  not has_column_privilege('authenticated', 'public.guests', 'email', 'update'),
  'diners cannot update their email directly'
);
select ok(
  has_column_privilege('authenticated', 'public.guests', 'first_name', 'update')
    and has_column_privilege('authenticated', 'public.guests', 'birthday_month', 'update'),
  'diners still update their name and birthday'
);
select ok(
  not has_column_privilege('authenticated', 'public.guests', 'email_confirmed_at', 'update'),
  'nor when it was confirmed'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$update public.guests set email = 'gita@example.test' where id = tests.uid('guest_g')$$,
  '42501', null, 'guest G cannot set an email on their profile'
);

-- ---------------------------------------------------------------------------------------------
-- Signing up: a typed email stays unconfirmed; Google's verified email wins
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('pia');
select lives_ok(
  $$select public.complete_sign_up('Pia', ' Pia@Example.TEST ', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'Pia signs up with her phone and types her email'
);
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is null) from public.guests where user_id = tests.uid('pia')),
  'pia@example.test true', 'the typed email is kept, in lower case, unconfirmed'
);

select tests.authenticate_as('gus');
select lives_ok(
  $$select public.complete_sign_up('Gus', 'gus.typed@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'Gus, who came with Google, signs up and types another email'
);
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('gus')),
  'gus.google@example.test true', 'his Google email is the account email, confirmed'
);
select tests.authenticate_as('gil');
select lives_ok(
  $$select public.complete_sign_up('Gil', null, 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  'Gil, who came with Google too, is not asked for an email'
);
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('gil')),
  'gil.google@example.test true', 'and has Google''s, confirmed'
);

select tests.authenticate_as('uma');
select lives_ok($$select public.ensure_guest('Uma')$$, 'Uma makes her profile from her first name');
select tests.as_postgres();
select lives_ok(
  $$insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), 'google-sub-uma', tests.uid('uma'),
      '{"sub":"google-sub-uma","email":"uma.google@example.test","email_verified":false}', 'google', now(), now(), now())$$,
  'Uma connects a Google account whose email Google did not verify'
);
select is(
  (select email from public.guests where user_id = tests.uid('uma')), null,
  'an unverified Google email is not taken'
);

-- ---------------------------------------------------------------------------------------------
-- A new email takes effect only once its link is opened
-- ---------------------------------------------------------------------------------------------

-- updateUser({ email }): Supabase Auth keeps the new address in email_change until the link.
update auth.users set email_change = 'pia.new@example.test', email_change_sent_at = now()
where id = tests.uid('pia');
select is(
  (select email from public.guests where user_id = tests.uid('pia')), 'pia@example.test',
  'asking for a new email changes nothing yet'
);
select tests.authenticate_as('pia');
select is(
  public.get_my_account() ->> 'email_pending', 'pia.new@example.test',
  'the account screen shows the address waiting for its link'
);
select is(
  (public.get_my_account() -> 'email_pending_current_link')::boolean, false,
  'with no sign-in email yet, the new address''s link is the only one'
);

-- The link: Supabase Auth moves email_change to email and confirms it.
select tests.as_postgres();
update auth.users
set email = 'pia.new@example.test', email_change = '', email_confirmed_at = now()
where id = tests.uid('pia');
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('pia')),
  'pia.new@example.test true', 'once the link is opened, the new email is the account email, confirmed'
);

select tests.authenticate_as('pia');
select is(
  public.get_my_account() ->> 'email_pending', null, 'nothing waits for a link any more'
);
select lives_ok(
  $$select public.complete_sign_up('Pia', 'pia@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'Pia goes through sign-up again with her old email'
);
select tests.as_postgres();
select is(
  (select email from public.guests where user_id = tests.uid('pia')), 'pia.new@example.test',
  'a typed email never replaces a confirmed one'
);
select tests.authenticate_as('pia');
select lives_ok($$select public.save_my_email('pia@example.test')$$, 'nor does adding it later fail');
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('pia')),
  'pia.new@example.test true', 'and the confirmed one stays, confirmed'
);

-- A second change on an account whose email is already confirmed: Supabase Auth leaves
-- email_confirmed_at as it was and changes only the email.
update auth.users set email = 'pia.second@example.test' where id = tests.uid('pia');
select is(
  (select email from public.guests where user_id = tests.uid('pia')), 'pia.second@example.test',
  'a later confirmed change is followed too'
);

-- ---------------------------------------------------------------------------------------------
-- Connecting and disconnecting Google
-- ---------------------------------------------------------------------------------------------

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
values (tests.uid('pia_google'), 'google-sub-pia', tests.uid('pia'),
  '{"sub":"google-sub-pia","email":"pia.google@example.test","email_verified":true}', 'google',
  now(), now(), now());
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('pia')),
  'pia.google@example.test true', 'connecting Google makes its email the account email'
);
select tests.authenticate_as('pia');
select is(
  public.get_my_account() -> 'google',
  '{"connected": true, "email": "pia.google@example.test", "can_disconnect": true}'::jsonb,
  'the account screen shows Google connected, and that it can be disconnected'
);

-- A new email confirmed after that wins again; Google's next sign-in (Supabase Auth saves the
-- whole identity, user_id included) does not take it back.
select tests.as_postgres();
update auth.users set email = 'pia.third@example.test' where id = tests.uid('pia');
update auth.identities
set user_id = user_id, identity_data = identity_data || '{"name":"Pia"}', last_sign_in_at = now()
where id = tests.uid('pia_google');
select is(
  (select email from public.guests where user_id = tests.uid('pia')), 'pia.third@example.test',
  'a later email stays through Google''s next sign-in'
);

-- unlinkIdentity: the identity goes, and Supabase Auth clears its email as no identity left
-- carries it.
delete from auth.identities where id = tests.uid('pia_google');
update auth.users set email = null, email_confirmed_at = null where id = tests.uid('pia');
select is(
  (select email || ' ' || (email_confirmed_at is not null) from public.guests where user_id = tests.uid('pia')),
  'pia.third@example.test true', 'disconnecting Google keeps the account email'
);
select tests.authenticate_as('pia');
select is(
  public.get_my_account() -> 'google',
  '{"connected": false, "email": null, "can_disconnect": false}'::jsonb,
  'the account screen shows Google disconnected'
);

-- A merge ticket moves a Google sign-in to the phone account (redeem_merge_ticket).
select tests.as_postgres();
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values (tests.uid('pia_google_only'), 'authenticated', 'authenticated', 'pia.moved@example.test',
  now(), '{"provider":"google","providers":["google"]}', '{}', now(), now());
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
values (tests.uid('pia_google_moved'), 'google-sub-pia-2', tests.uid('pia_google_only'),
  '{"sub":"google-sub-pia-2","email":"pia.moved@example.test","email_verified":true}', 'google',
  now(), now(), now());
update auth.identities set user_id = tests.uid('pia') where id = tests.uid('pia_google_moved');
select is(
  (select email from public.guests where user_id = tests.uid('pia')), 'pia.moved@example.test',
  'a Google sign-in moved onto the account brings its email too'
);

-- ---------------------------------------------------------------------------------------------
-- A new number takes effect only once its code is entered
-- ---------------------------------------------------------------------------------------------

update auth.users set phone_change = '14165550159', phone_change_sent_at = now()
where id = tests.uid('pia');
select is(
  (select phone_e164 from public.guests where user_id = tests.uid('pia')), '+14165550150',
  'asking for a new number changes nothing yet'
);
select tests.authenticate_as('pia');
select is(
  public.get_my_account() ->> 'phone_pending', '+14165550159',
  'the account screen shows the number waiting for its code, with its plus'
);
select tests.as_postgres();
update auth.users
set phone = '14165550159', phone_change = '', phone_confirmed_at = now()
where id = tests.uid('pia');
select is(
  (select phone_e164 from public.guests where user_id = tests.uid('pia')), '+14165550159',
  'once the code is entered, the profile has the new number'
);
select is(
  (select count(*)::int from public.guests where user_id = tests.uid('pia')), 1,
  'and it is still the same profile, rewards and all'
);

-- ---------------------------------------------------------------------------------------------
-- The triggers never block Supabase Auth
-- ---------------------------------------------------------------------------------------------

select lives_ok(
  $$update auth.users set email = 'uma@localhost', email_confirmed_at = now() where id = tests.uid('uma')$$,
  'Supabase Auth confirms an email the profile cannot take (no dot after the @)'
);
select is(
  (select email from public.guests where user_id = tests.uid('uma')), null,
  'the profile keeps what it had'
);
select lives_ok(
  $$update auth.users set phone = '1', phone_confirmed_at = now() where id = tests.uid('uma')$$,
  'Supabase Auth saves a number the profile cannot take'
);
select is(
  (select phone_e164 from public.guests where user_id = tests.uid('uma')), '+14165550152',
  'the profile keeps its number'
);
select lives_ok(
  $$update auth.users set email = 'no-guest@example.test', email_confirmed_at = now() where id = tests.uid('stranger')$$,
  'an account without a profile confirms an email'
);

-- ---------------------------------------------------------------------------------------------
-- get_my_account
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.get_my_account()$$, '42501', 'Not available to an anonymous session',
  'an anonymous session has no account screen'
);
select tests.authenticate_as('stranger');
select is(public.get_my_account(), null, 'an account without a profile gets null');

select tests.authenticate_as('gus');
select is(
  public.get_my_account() - 'consents',
  jsonb_build_object(
    'first_name', 'Gus',
    'email', 'gus.google@example.test',
    'email_confirmed', true,
    'email_pending', null,
    'email_pending_current_link', false,
    'phone', '+14165550151',
    'phone_pending', null,
    'birthday', null,
    'locale', 'en',
    'google', jsonb_build_object(
      'connected', true, 'email', 'gus.google@example.test', 'can_disconnect', true
    )
  ),
  'Gus sees his details, his Google email confirmed, and Google connected'
);
select is(
  public.get_my_account() -> 'consents',
  '{"push": null, "restaurants": []}'::jsonb,
  'he has answered nothing and joined no restaurant yet'
);

-- Gus has a sign-in email (Google's), so Supabase's secure email change also sends a link there.
select tests.as_postgres();
update auth.users
set email_change = 'gus.new@example.test', email_change_token_new = 'token-new',
  email_change_token_current = 'token-current', email_change_sent_at = now()
where id = tests.uid('gus');
select tests.authenticate_as('gus');
select ok(
  (public.get_my_account() -> 'email_pending_current_link')::boolean,
  'the account screen says the link to his current address is still unopened'
);
select tests.as_postgres();
update auth.users set email_change_token_current = '', email_change_confirm_status = 1
where id = tests.uid('gus');
select tests.authenticate_as('gus');
select is(
  (public.get_my_account() ->> 'email_pending') || ' '
    || (public.get_my_account() ->> 'email_pending_current_link'),
  'gus.new@example.test false', 'once that one is opened, only the new address''s link is left'
);
select tests.as_postgres();
select is(
  (select email from public.guests where user_id = tests.uid('gus')), 'gus.google@example.test',
  'and his email has not changed yet'
);
-- An anonymous session's new email is confirmed without a link when email confirmations are off.
-- Confirmed before its profile existed, it does not count as confirmed for the profile.
insert into auth.users (id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (tests.uid('eve'), 'authenticated', 'authenticated', 'someone.else@example.test', now(),
  '14165550153', now(), '{"provider":"email","providers":["email","phone"]}', '{}', now(), now());
select tests.authenticate_as('eve');
select lives_ok(
  $$select public.complete_sign_up('Eve', 'someone.else@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'an account whose sign-in email was confirmed before it had a profile signs up'
);
select is(
  (public.get_my_account() ->> 'email_confirmed')::boolean, false,
  'its email is not confirmed until a link is opened while the profile exists'
);

select tests.authenticate_as('guest_g');
select is(
  tests.rows($$update public.guests set birthday_month = 3, birthday_day = 14 where id = tests.uid('guest_g')$$),
  1, 'guest G adds a birthday on their profile'
);
select lives_ok(
  $$select public.update_consent(null, 'push', true, 'push-2026-12', 'app_push_primer')$$,
  'guest G turns on notifications for Abar'
);
select is(
  public.get_my_account() -> 'birthday', '{"month": 3, "day": 14, "year": null}'::jsonb,
  'the birthday reads as month, day and year'
);
select is(
  public.get_my_account() -> 'consents',
  jsonb_build_object(
    'push', jsonb_build_object('granted', true, 'wording_version', 'push-2026-12'),
    'restaurants', jsonb_build_array(jsonb_build_object(
      'restaurant_id', tests.uid('rest_a'),
      'name', 'Test Kitchen A',
      'slug', 'test-a',
      'email', null,
      'sms', jsonb_build_object('granted', true, 'wording_version', 'claim-v1'),
      'push', null
    ))
  ),
  'guest G sees Abar-wide notifications and restaurant A with its text offers'
);

select tests.authenticate_as('guest_h');
select is(
  jsonb_path_query_array(public.get_my_account(), '$.consents.restaurants[*].slug'),
  '["test-a", "test-b"]'::jsonb, 'guest H sees their two restaurants, by name, and nobody else''s'
);

-- ---------------------------------------------------------------------------------------------
-- get_my_orders
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  jsonb_path_query_array(public.get_my_orders(), '$[*].id'),
  jsonb_build_array(tests.uid('order_g_a'), tests.uid('order_g_old')),
  'guest G gets their orders, newest first'
);
select is(
  public.get_my_orders() -> 0 -> 'restaurant',
  '{"name": "Test Kitchen A", "slug": "test-a", "timezone": "America/Toronto"}'::jsonb,
  'each order carries its restaurant''s name, slug and time zone'
);
select is(
  (public.get_my_orders() -> 0) - 'restaurant',
  public.get_my_order(tests.uid('order_g_a')),
  'the rest is the order as get_my_order() reads it'
);
select is(
  jsonb_path_query_array(public.get_my_orders(p_active_only => true), '$[*].id'),
  jsonb_build_array(tests.uid('order_g_a')),
  'only orders still on their way, for Home'
);
select is(
  jsonb_path_query_array(
    public.get_my_orders(p_before => (select created_at from public.orders where id = tests.uid('order_g_a'))),
    '$[*].id'
  ),
  jsonb_build_array(tests.uid('order_g_old')),
  'the next page starts before the last order shown'
);
select is(jsonb_array_length(public.get_my_orders(p_limit => 1)), 1, 'a page can be one order');
select is(jsonb_array_length(public.get_my_orders(p_limit => 0)), 1, 'a limit below 1 reads as 1');
select is(jsonb_array_length(public.get_my_orders(p_limit => 1000)), 2, 'a limit above 50 reads as 50');

select tests.authenticate_as('guest_h');
select is(
  jsonb_path_query_array(public.get_my_orders(), '$[*].id'),
  jsonb_build_array(tests.uid('order_h_b')), 'guest H sees only their own order'
);
select tests.authenticate_as_anonymous('anon_x');
select is(public.get_my_orders(), '[]'::jsonb, 'an anonymous session with no orders gets an empty list');
select tests.as_anon();
select throws_ok($$select public.get_my_orders()$$, '42501', null, 'nobody signed out can call it');

-- ---------------------------------------------------------------------------------------------
-- update_consent: a restaurant's wording needs its restaurant
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.update_consent(null, 'sms', true, 'promo-sms-2026-12', 'app_settings')$$,
  '22023', 'Consent wording promo-sms-2026-12 is a restaurant''s and needs its restaurant',
  'offers cannot be turned on for Abar as a whole'
);
select lives_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'email', true, 'promo-email-2026-12', 'app_settings')$$,
  'guest G turns on email offers from restaurant A'
);
-- The account screen's switches: one statement for each channel.
select lives_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'email', true, 'offers-email-2026-12', 'app_settings')$$,
  'or with the statement for emails only'
);
select lives_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'sms', true, 'offers-sms-2026-12', 'app_settings')$$,
  'and text offers with the statement for texts only'
);
select throws_ok(
  $$select public.update_consent(tests.uid('rest_a'), 'sms', true, 'offers-email-2026-12', 'app_settings')$$,
  '22023', 'Consent wording offers-email-2026-12 is for email, not sms',
  'agreeing to emails is no consent to texts'
);
select throws_ok(
  $$select public.update_consent(null, 'email', true, 'offers-email-2026-12', 'app_settings')$$,
  '22023', 'Consent wording offers-email-2026-12 is a restaurant''s and needs its restaurant',
  'these too are one restaurant''s'
);
select tests.as_postgres();
select is(
  (select array_agg(c.channel || ' ' || c.granted || ' ' || c.wording_version || ' ' || (c.wording_text_hash = w.body_sha256)
     order by c.channel::text)
   from public.consents c join public.consent_wordings w on w.version = c.wording_version
   where c.guest_id = tests.uid('guest_g') and c.wording_version like 'offers-%'),
  array['email true offers-email-2026-12 true', 'sms true offers-sms-2026-12 true'],
  'each consent keeps its own statement and its hash'
);

select * from finish();
rollback;
