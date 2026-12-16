-- Linking Google to a phone account through a merge ticket: who may make a ticket from a Google
-- account, when redeeming it moves the Google sign-in to the caller (and when it does not), and
-- what the caller's account looks like afterwards. As Google-only accounts, a Google account with
-- a phone, a restaurant member who uses Google, phone accounts with and without a sign-in email,
-- and an account without a phone.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(48);

-- Values the functions return, kept for later checks.
create temporary table kept (name text primary key, value text not null);
grant select, insert on kept to anon, authenticated, service_role;

-- People for this file (fictional; 555-01xx numbers stored without the plus, like Supabase Auth).
-- google_*: signed in with Google, so Supabase confirmed their email. phone_p signed up with a
-- phone and has no sign-in email; phone_u has an unconfirmed one and phone_e a confirmed one.
insert into auth.users (id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select tests.uid(u.name), 'authenticated', 'authenticated', u.email,
  case when u.email_confirmed then now() end, u.phone,
  case when u.phone is not null then now() end, u.app_meta::jsonb, '{}', now(), now()
from (values
  ('google_g', 'google-g@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_c', 'google-c@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_u', 'google-u@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_e', 'google-e@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_n', 'google-n@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_x', 'google-x@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_t', 'google-t@example.test', true, null, '{"provider":"google","providers":["google"]}'),
  ('google_owner', 'google-owner@example.test', true, null,
    '{"provider":"google","providers":["google"]}'),
  ('google_phone', 'google-phone@example.test', true, '14165550141',
    '{"provider":"google","providers":["google","phone"]}'),
  ('phone_p', null, false, '14165550140', '{"provider":"phone","providers":["phone"]}'),
  ('phone_u', 'phone-u@example.test', false, '14165550142', '{"provider":"phone","providers":["phone"]}'),
  ('phone_e', 'phone-e@example.test', true, '14165550143', '{"provider":"phone","providers":["phone"]}'),
  ('phone_t', null, false, '14165550145', '{"provider":"phone","providers":["phone"]}')
) as u (name, email, email_confirmed, phone, app_meta);

-- Their identities, as Supabase Auth keeps them. google_c's Google email is restaurant owner A's
-- sign-in email (Google accounts can change their address). Phone identities are a day older.
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
select gen_random_uuid(), i.provider_id, tests.uid(i.name), i.data::jsonb, i.provider, now(),
  now() - make_interval(days => i.days_old), now()
from (values
  ('google_g', 'google', 'google-sub-g',
    '{"sub":"google-sub-g","email":"google-g@example.test","email_verified":true}', 0),
  ('google_c', 'google', 'google-sub-c',
    '{"sub":"google-sub-c","email":"owner-a@example.test","email_verified":true}', 0),
  ('google_u', 'google', 'google-sub-u',
    '{"sub":"google-sub-u","email":"google-u@example.test","email_verified":true}', 0),
  ('google_e', 'google', 'google-sub-e',
    '{"sub":"google-sub-e","email":"google-e@example.test","email_verified":true}', 0),
  ('google_n', 'google', 'google-sub-n',
    '{"sub":"google-sub-n","email":"google-n@example.test","email_verified":true}', 0),
  ('google_x', 'google', 'google-sub-x',
    '{"sub":"google-sub-x","email":"google-x@example.test","email_verified":true}', 0),
  ('google_t', 'google', 'google-sub-t',
    '{"sub":"google-sub-t","email":"google-t@example.test","email_verified":true}', 0),
  ('google_owner', 'google', 'google-sub-owner',
    '{"sub":"google-sub-owner","email":"google-owner@example.test","email_verified":true}', 0),
  ('google_phone', 'google', 'google-sub-phone',
    '{"sub":"google-sub-phone","email":"google-phone@example.test","email_verified":true}', 0),
  ('google_phone', 'phone', tests.uid('google_phone')::text,
    format('{"sub":"%s","phone":"14165550141"}', tests.uid('google_phone')), 0),
  ('phone_p', 'phone', tests.uid('phone_p')::text,
    format('{"sub":"%s","phone":"14165550140"}', tests.uid('phone_p')), 1),
  ('phone_u', 'phone', tests.uid('phone_u')::text,
    format('{"sub":"%s","phone":"14165550142"}', tests.uid('phone_u')), 1),
  ('phone_e', 'phone', tests.uid('phone_e')::text,
    format('{"sub":"%s","phone":"14165550143"}', tests.uid('phone_e')), 1),
  ('phone_t', 'phone', tests.uid('phone_t')::text,
    format('{"sub":"%s","phone":"14165550145"}', tests.uid('phone_t')), 1)
) as i (name, provider, provider_id, data, days_old);

-- google_owner manages restaurant A; google_g has a phone's push token from the app.
insert into public.restaurant_members (restaurant_id, user_id, role)
values (tests.uid('rest_a'), tests.uid('google_owner'), 'manager');
insert into public.push_tokens (user_id, expo_push_token, platform)
values (tests.uid('google_g'), 'ExponentPushToken[google-g-phone-1]', 'android');

-- ---------------------------------------------------------------------------------------------
-- private.is_google_only
-- ---------------------------------------------------------------------------------------------

select ok(
  private.is_google_only(tests.uid('google_g')),
  'an account with only a Google sign-in is Google-only'
);
select ok(
  not private.is_google_only(tests.uid('google_owner')),
  'a restaurant member is not Google-only, even with only a Google sign-in'
);
select ok(
  not private.is_google_only(tests.uid('google_phone')),
  'a Google account with a confirmed phone is not Google-only'
);
select ok(
  not private.is_google_only(tests.uid('phone_p')) and not private.is_google_only(tests.uid('anon_x')),
  'phone accounts and anonymous sessions are not Google-only'
);
select ok(
  not has_function_privilege('anon', 'private.is_google_only(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.is_google_only(uuid)', 'execute')
    and not has_function_privilege('service_role', 'private.is_google_only(uuid)', 'execute'),
  'no client role can call private.is_google_only'
);

-- ---------------------------------------------------------------------------------------------
-- create_merge_ticket from a Google account
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('google_g');
select lives_ok(
  $$insert into kept values ('ticket_g', public.create_merge_ticket())$$,
  'a Google-only account creates a merge ticket'
);
select ok(
  (select value ~ '^[0-9a-f]{64}$' from kept where name = 'ticket_g'),
  'its token is 64 lowercase hex characters'
);

select tests.authenticate_as_anonymous('google_g');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this',
  'a Google-only account cannot make a ticket with a token that claims to be anonymous'
);

select tests.authenticate_as('google_owner');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this', 'a restaurant member cannot make a merge ticket'
);

select tests.authenticate_as('google_phone');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this',
  'a Google account with a confirmed phone cannot make a merge ticket'
);

select tests.authenticate_as('phone_p');
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', 'Only an anonymous session can do this', 'a phone account cannot make a merge ticket'
);

select tests.authenticate_as('google_c');
insert into kept values ('ticket_c', public.create_merge_ticket());
select tests.authenticate_as('google_u');
insert into kept values ('ticket_u', public.create_merge_ticket());
select tests.authenticate_as('google_e');
insert into kept values ('ticket_e', public.create_merge_ticket());
select tests.authenticate_as('google_n');
insert into kept values ('ticket_n', public.create_merge_ticket());
select tests.authenticate_as('google_x');
insert into kept values ('ticket_x', public.create_merge_ticket());

-- ---------------------------------------------------------------------------------------------
-- redeem_merge_ticket: when Google stays where it is
-- ---------------------------------------------------------------------------------------------

-- An account without a phone takes the things but not the Google sign-in.
select tests.authenticate_as('stranger');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_n')) ->> 'google_linked',
  'false', 'a caller without a phone does not get the Google sign-in'
);

-- A caller with an unconfirmed sign-in email would lose its phone at the next Google sign-in.
select tests.authenticate_as('phone_u');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_u')) ->> 'google_linked',
  'false', 'a caller with an unconfirmed sign-in email does not get the Google sign-in'
);

-- google_c's Google email is another account's sign-in email, so phone P could not take it.
select tests.authenticate_as('phone_p');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_c')) ->> 'google_linked',
  'false', 'a Google email that another account signs in with is not taken'
);

-- google_x confirms a phone of its own after making its ticket.
select tests.as_postgres();
update auth.users set phone = '14165550144', phone_confirmed_at = now() where id = tests.uid('google_x');
select tests.authenticate_as('phone_p');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_x'))$$,
  '23514', 'The account that made this merge ticket is no longer anonymous',
  'a ticket from a Google account that has since confirmed a phone is refused'
);

select tests.as_postgres();
select ok(
  (select count(*) = 3 from auth.users
   where id in (tests.uid('google_n'), tests.uid('google_u'), tests.uid('google_c'))),
  'the Google accounts that were not linked still exist'
);
select ok(
  (select bool_and(i.user_id = tests.uid(n.name))
   from (values ('google_n', 'google-sub-n'), ('google_u', 'google-sub-u'),
     ('google_c', 'google-sub-c')) n (name, sub)
   join auth.identities i on i.provider = 'google' and i.provider_id = n.sub),
  'their Google sign-ins stay with them'
);
select ok(
  (select email = 'phone-u@example.test' and email_confirmed_at is null
   from auth.users where id = tests.uid('phone_u')),
  'the caller with an unconfirmed email keeps it as it was'
);
select ok(
  (select email is null and email_confirmed_at is null and raw_app_meta_data -> 'providers' = '["phone"]'
   from auth.users where id = tests.uid('phone_p')),
  'phone P is unchanged by a ticket that did not link'
);
select ok(
  (select redeemed_at is not null and redeemed_by = tests.uid('phone_p')
   from public.merge_tickets
   where token_hash = encode(extensions.digest((select value from kept where name = 'ticket_c'), 'sha256'), 'hex')),
  'a ticket that did not link is still marked used'
);

-- ---------------------------------------------------------------------------------------------
-- redeem_merge_ticket: Google moves to the phone account
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('phone_p');
select lives_ok(
  $$insert into kept values (
    'summary_g', public.redeem_merge_ticket((select value from kept where name = 'ticket_g'))::text
  )$$,
  'phone P redeems the Google-only account''s ticket'
);
select is(
  (select value::jsonb from kept where name = 'summary_g'),
  '{"orders_moved": 0, "orders_skipped": 0, "push_tokens_moved": 1, "chat_sessions_moved": 0, "google_linked": true}'::jsonb,
  'the summary says the push token moved and Google is linked'
);
select is(
  (select count(*)::int from public.push_tokens where expo_push_token = 'ExponentPushToken[google-g-phone-1]'),
  1, 'phone P now sees the Google account''s push token'
);

select tests.as_postgres();
select is(
  (select user_id from auth.identities where provider = 'google' and provider_id = 'google-sub-g'),
  tests.uid('phone_p'), 'the Google sign-in now opens phone P''s account'
);
select ok(
  not exists (select 1 from auth.users where id = tests.uid('google_g')),
  'the empty Google-only account is gone'
);
select ok(
  not exists (select 1 from auth.identities where user_id = tests.uid('google_g')),
  'nothing of it is left in identities'
);
select ok(
  (select email = 'google-g@example.test' and email_confirmed_at is not null
   from auth.users where id = tests.uid('phone_p')),
  'phone P gets the Google email as its confirmed sign-in email'
);
select is(
  (select raw_app_meta_data -> 'providers' from auth.users where id = tests.uid('phone_p')),
  '["phone", "google"]'::jsonb, 'the providers list has the phone first, then Google'
);
select is(
  (select raw_app_meta_data ->> 'provider' from auth.users where id = tests.uid('phone_p')),
  'phone', 'the first provider stays the phone'
);
select is(
  (select raw_user_meta_data -> 'email_verified' from auth.users where id = tests.uid('phone_p')),
  'true'::jsonb, 'the user metadata says the email is verified, as Supabase Auth''s linking does'
);
select ok(
  (select phone = '14165550140' and phone_confirmed_at is not null
   from auth.users where id = tests.uid('phone_p'))
  and exists (select 1 from auth.identities where user_id = tests.uid('phone_p') and provider = 'phone'),
  'phone P keeps its phone and its phone sign-in'
);
select is(
  (select user_id from public.push_tokens where expo_push_token = 'ExponentPushToken[google-g-phone-1]'),
  tests.uid('phone_p'), 'the push token belongs to phone P'
);
select ok(
  not exists (
    select 1 from public.merge_tickets
    where token_hash = encode(extensions.digest((select value from kept where name = 'ticket_g'), 'sha256'), 'hex')
  ),
  'the used ticket went with the Google-only account'
);

select tests.authenticate_as('phone_p');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_g'))$$,
  '22023', 'Unknown merge ticket', 'the ticket cannot be used again'
);
select tests.authenticate_as('phone_e');
select throws_ok(
  $$select public.redeem_merge_ticket((select value from kept where name = 'ticket_g'))$$,
  '22023', 'Unknown merge ticket', 'nor by anyone else'
);

-- A caller that already has a confirmed sign-in email keeps it.
select tests.authenticate_as('phone_e');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_e')) ->> 'google_linked',
  'true', 'a caller with a confirmed sign-in email gets the Google sign-in'
);
select tests.as_postgres();
select is(
  (select user_id from auth.identities where provider = 'google' and provider_id = 'google-sub-e'),
  tests.uid('phone_e'), 'that Google sign-in now opens phone E''s account'
);
select ok(
  (select email = 'phone-e@example.test' and email_confirmed_at is not null
   from auth.users where id = tests.uid('phone_e')),
  'phone E keeps its own sign-in email'
);
select ok(
  not exists (select 1 from auth.users where id = tests.uid('google_e')),
  'and the Google-only account is gone'
);

-- ---------------------------------------------------------------------------------------------
-- Anonymous tickets are unchanged
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
insert into kept values ('ticket_anon', public.create_merge_ticket());
select tests.authenticate_as('phone_e');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_anon')) ->> 'google_linked',
  'false', 'a ticket from an anonymous session never links Google'
);
select tests.as_postgres();
select ok(
  exists (select 1 from auth.users where id = tests.uid('anon_x') and is_anonymous),
  'and the anonymous account stays, for the cleanup job'
);

-- ---------------------------------------------------------------------------------------------
-- Two tickets in one sign-in: an anonymous session tapped Google
-- ---------------------------------------------------------------------------------------------

-- The app holds a ticket from the anonymous session, signs in with Google (a new Google-only
-- account) and makes a second one there. After the texted code, phone T redeems both in a row.
select tests.as_postgres();
insert into public.push_tokens (user_id, expo_push_token, platform)
values (tests.uid('anon_y'), 'ExponentPushToken[anon-y-phone-1]', 'ios');
select tests.authenticate_as_anonymous('anon_y');
insert into kept values ('ticket_anon_y', public.create_merge_ticket());
select tests.authenticate_as('google_t');
insert into kept values ('ticket_t', public.create_merge_ticket());

select tests.authenticate_as('phone_t');
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_anon_y')),
  '{"orders_moved": 0, "orders_skipped": 0, "push_tokens_moved": 1, "chat_sessions_moved": 0, "google_linked": false}'::jsonb,
  'the anonymous ticket first: its push token moves, nothing about Google'
);
select is(
  public.redeem_merge_ticket((select value from kept where name = 'ticket_t')) ->> 'google_linked',
  'true', 'then the Google-only ticket, by the same caller: Google is linked'
);
select tests.as_postgres();
select is(
  (select user_id from auth.identities where provider = 'google' and provider_id = 'google-sub-t'),
  tests.uid('phone_t'), 'that Google sign-in now opens phone T''s account'
);
select ok(
  (select email = 'google-t@example.test' and email_confirmed_at is not null
   from auth.users where id = tests.uid('phone_t'))
  and (select user_id = tests.uid('phone_t') from public.push_tokens
       where expo_push_token = 'ExponentPushToken[anon-y-phone-1]'),
  'phone T has the Google email and the anonymous session''s push token'
);

-- ---------------------------------------------------------------------------------------------
-- Who may redeem
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('google_n');
select throws_ok(
  $$select public.redeem_merge_ticket(repeat('cd', 32))$$,
  '22023', 'Unknown merge ticket', 'a Google-only caller reaches the ticket checks like anyone else'
);
select tests.as_anon();
select throws_ok(
  $$select public.redeem_merge_ticket(repeat('cd', 32))$$,
  '42501', null, 'anon cannot redeem a ticket'
);
select tests.as_service();
select throws_ok(
  $$select public.create_merge_ticket()$$,
  '42501', null, 'the service role cannot make a ticket'
);

select * from finish();
rollback;
