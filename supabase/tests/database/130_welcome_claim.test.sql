-- Sign-up and the welcome gift of a first order: legal versions and acceptances, complete_sign_up,
-- get_my_order_perks and claim_order_perks (when the gift comes, one per phone number per
-- restaurant, the offers box, the welcome message), save_my_email and get_my_rewards. Allowed and
-- denied cases for each, as anon, an anonymous session, a diner before and after signing up, a diner
-- whose number had another account, and the service role. Points: 370_order_points.test.sql.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(152);

-- More people for this file (fictional 555-01xx numbers, stored without the plus like Supabase
-- Auth does): three new diners with confirmed phones, a Google account with no phone yet, and an
-- old account that once had Nora's number (it has a guest profile with that number, and a
-- welcome gift at restaurant B).
insert into auth.users (id, aud, role, email, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values
  (tests.uid('nora'), 'authenticated', 'authenticated', null, '14165550130', now(), '{}', '{}',
    now(), now()),
  (tests.uid('milo'), 'authenticated', 'authenticated', null, '14165550132', now(), '{}', '{}',
    now(), now()),
  (tests.uid('zoe'), 'authenticated', 'authenticated', null, '14165550133', now(), '{}', '{}',
    now(), now()),
  (tests.uid('google_only'), 'authenticated', 'authenticated', 'google-only@example.test', null,
    null, '{"provider":"google"}', '{}', now(), now()),
  (tests.uid('old_account'), 'authenticated', 'authenticated', null, null, null, '{}', '{}',
    now(), now());

insert into public.guests (id, user_id, first_name, phone_e164, email)
values (tests.uid('old_guest'), tests.uid('old_account'), 'Old', '+14165550130', 'old@example.test');

insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
values (tests.uid('old_reward_b'), tests.uid('offer_b'), tests.uid('old_guest'), tests.uid('rest_b'),
  'QDB234', now() + interval '14 days', '{"expiry_days":14}');

-- Values the functions return, kept for later checks.
create temporary table kept (name text primary key, value text not null);
grant select, insert on kept to anon, authenticated, service_role;

-- An order at a table with a code, placed without a guest profile unless the account has one and
-- p_known says that it did by then.
create function tests.place(p_name text, p_user text, p_restaurant text, p_known boolean default false)
returns void
language sql
security definer
as $$
  insert into public.orders (id, restaurant_id, user_id, guest_id, table_id, table_label, channel,
    subtotal_cents, currency, idempotency_key)
  select tests.uid(p_name), tests.uid(p_restaurant), tests.uid(p_user),
    case when p_known then (select g.id from public.guests g where g.user_id = tests.uid(p_user)) end,
    t.id, t.label, 'web', 2400, 'CAD', 'idem-' || p_name
  from public.dining_tables t
  where t.id = tests.uid(replace(p_restaurant, 'rest_', 'table_'))
$$;

create function tests.move(p_name text, p_status public.order_status)
returns void
language sql
security definer
as $$ update public.orders set status = p_status where id = tests.uid(p_name) $$;

-- The gift on an order's page, and what the page asks for first.
create function tests.gift(p_name text)
returns text
language sql
as $$ select public.get_my_order_perks(tests.uid(p_name)) #>> '{gift,state}' $$;
create function tests.needs(p_name text)
returns text
language sql
as $$ select public.get_my_order_perks(tests.uid(p_name)) ->> 'needs' $$;

-- The rewards an order gave: 'active', 'void'...
create function tests.gave(p_name text)
returns text[]
language sql
security definer
as $$
  select array_agg(rw.status::text order by rw.issued_at) from public.rewards rw
  where rw.order_id = tests.uid(p_name)
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- legal_versions and the offers wording
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(version || ' ' || document || ' ' || text_sha256 order by version)
   from public.legal_versions),
  array[
    'privacy-2026-12 privacy 2da2e39a3bba9a2e61852ef40e946c3d28357afa3caa9d66b831c53abbf7ef4c',
    'terms-2026-12 terms 09bc00e295c071c977ee4620a84c9bce9ca470fc1e655d92778b65c0cbe456f0'
  ],
  'the database holds the published legal versions with the hashes LEGAL_TEXT_SHA256 holds'
);
select throws_ok(
  $$update public.legal_versions set text_sha256 = repeat('0', 64) where version = 'terms-2026-12'$$,
  '42501', 'legal_versions is append-only', 'a published legal version cannot be changed'
);
select throws_ok(
  $$delete from public.legal_versions where version = 'terms-2026-12'$$,
  '42501', 'legal_versions is append-only', 'a published legal version cannot be deleted'
);
select throws_ok(
  $$insert into public.legal_versions (version, document, text_sha256)
    values ('terms-2027-01', 'privacy', repeat('a', 64))$$,
  '23514', null, 'a version names its own document'
);
select throws_ok(
  $$insert into public.legal_versions (version, document, text_sha256)
    values ('terms-v2', 'terms', repeat('a', 64))$$,
  '23514', null, 'a version has the <page>-<year>-<month> form'
);

select is(
  (select array_agg(version || ' ' || channel || ' ' || body_sha256 order by version)
   from public.consent_wordings where version like 'promo-%'),
  array[
    'promo-app-email-2026-12 email a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee',
    'promo-app-push-2026-12 push a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee',
    'promo-app-sms-2026-12 sms a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee',
    'promo-email-2026-12 email 3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01',
    'promo-sms-2026-12 sms 3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01'
  ],
  'the offers box is stored once per channel it covers, with one text and its hash'
);
select ok(
  (select body like '{restaurant} may send me offers %' and body like '% reply STOP or unsubscribe at any time.'
   from public.consent_wordings where version = 'promo-sms-2026-12'),
  'the offers statement is stored whole, with the restaurant as a placeholder'
);

-- ---------------------------------------------------------------------------------------------
-- complete_sign_up: denied
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '42501', null, 'anon cannot sign up'
);

select tests.as_service();
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '42501', null, 'the service role cannot sign up for someone'
);

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot sign up'
);

select tests.authenticate_as('google_only');
select throws_ok(
  $$select public.complete_sign_up('Gail', 'gail@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '42501', 'Phone number not confirmed', 'a Google account must confirm a phone number first'
);

select tests.authenticate_as('nora');
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_claim')$$,
  '22023', null, 'an unknown sign-up source is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', null)$$,
  '22023', null, 'a sign-up source is required'
);
select throws_ok(
  $$select public.complete_sign_up('   ', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'First name must be 1 to 60 characters', 'a blank first name is refused'
);
select throws_ok(
  $$select public.complete_sign_up(repeat('n', 61), 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'First name must be 1 to 60 characters', 'a first name over 60 characters is refused'
);
select throws_ok(
  $$select public.complete_sign_up(E'No\nra', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'First name must be 1 to 60 characters', 'a first name with a line break is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora at example', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'A valid email address is required', 'an email without @ and a domain is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', repeat('n', 250) || '@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'A valid email address is required', 'an email over 254 characters is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up', 3, null)$$,
  '22023', 'A birthday needs both a month and a day', 'a birthday month without a day is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up', 2, 30)$$,
  '22023', 'That day is not in that month', 'February 30 is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up', 13, 1)$$,
  '22023', 'That day is not in that month', 'month 13 is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2099-01', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'Unknown terms version: terms-2099-01', 'an unpublished terms version is refused'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'privacy-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '22023', 'Unknown terms version: privacy-2026-12', 'the privacy notice is not the terms'
);
select throws_ok(
  $$select public.complete_sign_up('Nora', 'nora@example.test', 'terms-2026-12', 'terms-2026-12', 'web_sign_up')$$,
  '22023', 'Unknown privacy notice version: terms-2026-12', 'the terms are not the privacy notice'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.guests where user_id = tests.uid('nora')),
  0, 'a refused sign-up creates no guest'
);

-- ---------------------------------------------------------------------------------------------
-- An order before signing up: its page offers the gift, and claiming it needs an account
-- ---------------------------------------------------------------------------------------------

select tests.place('nora 1', 'nora', 'rest_a');
select tests.place('anon 1', 'anon_x', 'rest_a');

select tests.as_anon();
select throws_ok($$select tests.gift('nora 1')$$, '42501', null, 'anon reads no order''s gift');
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim')$$,
  '42501', null, 'anon cannot claim'
);

select tests.as_service();
select throws_ok($$select tests.gift('nora 1')$$, '42501', null, 'nor does the service role read it');
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim')$$,
  '42501', null, 'the service role cannot claim for someone'
);

select tests.authenticate_as_anonymous('anon_x');
select is(
  public.get_my_order_perks(tests.uid('anon 1')) - 'points',
  '{"needs":"sign_up","gift":{"state":"offered","title":"Welcome gift",
    "reward_description":"A free dessert","reward_id":null}}'::jsonb,
  'the page of an order without an account offers the gift, for signing up'
);
select is(
  public.get_my_order_perks(tests.uid('nora 1')), null, 'nobody reads about someone else''s order'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('anon 1'), 'app_claim')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot claim'
);

select tests.authenticate_as('google_only');
select is(
  public.claim_order_perks(tests.uid('nora 1'), 'web_claim'),
  '{"ok":false,"error":"sign_up_needed"}'::jsonb,
  'an account without a confirmed phone has not signed up'
);

select tests.authenticate_as('nora');
select is(
  public.claim_order_perks(tests.uid('nora 1'), 'web_claim'),
  '{"ok":false,"error":"sign_up_needed"}'::jsonb,
  'nor has a confirmed phone without a guest profile'
);

select tests.authenticate_as('zoe');
select lives_ok($$select public.ensure_guest('Zoe')$$, 'Zoe gives her first name in the app');
select tests.place('zoe 1', 'zoe', 'rest_a', true);
select is(tests.gift('zoe 1') || ' ' || tests.needs('zoe 1'), 'offered sign_up', 'and orders there');
select is(
  public.claim_order_perks(tests.uid('zoe 1'), 'app_claim') ->> 'error',
  'sign_up_needed',
  'a guest who has not accepted the terms (the app''s first-name step) must finish signing up first'
);
select throws_ok(
  $$select public.save_my_email('zoe@example.test')$$,
  '42501', 'Sign-up is not finished', 'nor can she leave an email before that'
);
select tests.move('zoe 1', 'accepted');
select is(tests.gave('zoe 1'), null, 'the kitchen takes her order, and she gets no gift yet');

-- ---------------------------------------------------------------------------------------------
-- complete_sign_up: allowed
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select lives_ok(
  $$insert into kept values ('nora_guest', public.complete_sign_up(
      '  Nora ', ' Nora@Example.TEST ', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up', 2, 29
    )::text)$$,
  'a diner with a confirmed phone signs up (February 29 is a birthday)'
);

select tests.as_postgres();
select is(
  (select first_name || ' ' || phone_e164 || ' ' || email || ' ' || birthday_month || '/' || birthday_day
   from public.guests where id = (select value::uuid from kept where name = 'nora_guest')),
  'Nora +14165550130 nora@example.test 2/29',
  'the guest has the trimmed name, the account''s number, the email in lower case and the birthday'
);
select is(
  (select user_id from public.guests where id = (select value::uuid from kept where name = 'nora_guest')),
  tests.uid('nora'), 'the guest belongs to the caller'
);
select is(
  (select array_agg(terms_version || ' ' || privacy_version || ' ' || source)
   from public.legal_acceptances where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  array['terms-2026-12 privacy-2026-12 web_sign_up'],
  'the accepted versions and where they were accepted are recorded'
);

select tests.authenticate_as('nora');
select is(
  public.complete_sign_up('Nora', 'nora.b@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')::text,
  (select value from kept where name = 'nora_guest'),
  'signing up again returns the same guest'
);
select tests.as_postgres();
select is(
  (select email || ' ' || birthday_month || '/' || birthday_day from public.guests
   where id = (select value::uuid from kept where name = 'nora_guest')),
  'nora.b@example.test 2/29',
  'it updates the email and keeps the birthday when none is given'
);
select is(
  (select count(*)::int from public.legal_acceptances
   where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  2, 'each acceptance is a new row'
);

select tests.authenticate_as('guest_g');
select is(
  public.complete_sign_up('Gita', 'gita@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up'),
  tests.uid('guest_g'),
  'a guest from the app''s first-name step finishes signing up on the same profile'
);
select tests.as_postgres();
select is(
  (select phone_e164 || ' ' || email from public.guests where id = tests.uid('guest_g')),
  '+14165550101 gita@example.test',
  'their phone number stays and the email is added'
);

-- ---------------------------------------------------------------------------------------------
-- legal_acceptances: read your own, never write directly
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select is(
  (select count(*)::int from public.legal_acceptances), 2,
  'a diner reads their own acceptances only'
);
select throws_ok(
  $$insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
    values ((select value::uuid from kept where name = 'nora_guest'), 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '42501', null, 'a diner cannot write an acceptance directly'
);
select throws_ok(
  $$select * from public.legal_versions$$,
  '42501', null, 'a diner cannot read the legal versions table'
);

select tests.authenticate_as('guest_h');
select is(
  (select count(*)::int from public.legal_acceptances where guest_id = tests.uid('guest_g')), 0,
  'a diner cannot read another diner''s acceptances'
);

select tests.as_postgres();
select throws_ok(
  $$update public.legal_acceptances set source = 'app_sign_up'$$,
  '42501', 'legal_acceptances is append-only', 'an acceptance is never edited'
);
select throws_ok(
  $$delete from public.legal_acceptances$$,
  '42501', 'legal_acceptances is append-only', 'an acceptance is never deleted'
);
select throws_ok(
  $$insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
    values (tests.uid('guest_g'), 'privacy-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  '23514', null, 'the terms version must be a terms version'
);

-- ---------------------------------------------------------------------------------------------
-- claim_order_perks: refused input
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_settings')$$,
  '22023', null, 'an unknown claim source is refused'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim', array['push-2026-12'])$$,
  '22023', null, 'the push statement is not an offers box wording'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim', array['promo-sms-2099-01'])$$,
  '22023', null, 'an unknown wording is refused'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim', array['promo-sms-2026-12', 'promo-sms-2026-12'])$$,
  '22023', null, 'a channel is given once'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim', array['promo-sms-2026-12', 'push-2026-12'])$$,
  '22023', null, 'one wrong wording refuses the whole box'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'app_claim', array['push-2026-12'])$$,
  '22023', null, 'nor is the push statement one in the app: it does not name the restaurant'
);
select throws_ok(
  $$select public.claim_order_perks(tests.uid('nora 1'), 'web_claim', array['promo-app-push-2026-12'])$$,
  '22023', null, 'a yes to notifications is not given on the website'
);
select is(
  public.claim_order_perks(tests.uid('anon 1'), 'web_claim', array['promo-sms-2026-12']),
  '{"ok":false,"error":"unavailable"}'::jsonb, 'somebody else''s order is not hers to claim'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.consents where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  0, 'refused claims record nothing'
);

-- ---------------------------------------------------------------------------------------------
-- The gift of a first order
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select is(tests.gift('nora 1') || ' ' || tests.needs('nora 1'), 'offered claim', 'signed up, one tap is enough');
insert into kept values ('nora_claim', public.claim_order_perks(
  tests.uid('nora 1'), 'web_claim', array['promo-sms-2026-12', 'promo-email-2026-12'], 'testqra2'
)::text);
select is(
  (select value::jsonb #- '{perks,points}' from kept where name = 'nora_claim'),
  '{"ok":true,"perks":{"needs":null,"gift":{"state":"coming","title":"Welcome gift",
    "reward_description":"A free dessert","reward_id":null}}}'::jsonb,
  'claimed with the offers box ticked, the gift is on its way until the kitchen takes the order'
);
select is((select count(*)::int from public.get_my_rewards()), 0, 'so there is none yet');
select tests.move('nora 1', 'accepted');
select is(tests.gift('nora 1'), 'given', 'then it is given');
insert into kept values (
  'nora_reward_a', public.get_my_order_perks(tests.uid('nora 1')) #>> '{gift,reward_id}'
);

select tests.as_postgres();
select is(
  (select r.guest_id || ' ' || r.restaurant_id || ' ' || r.offer_id || ' ' || r.order_id || ' ' || r.status
   from public.rewards r where r.id = (select value::uuid from kept where name = 'nora_reward_a')),
  (select value from kept where name = 'nora_guest') || ' ' || tests.uid('rest_a') || ' '
    || tests.uid('offer_a') || ' ' || tests.uid('nora 1') || ' active',
  'the reward is Nora''s, at restaurant A, from its welcome offer and her order, and active'
);
select ok(
  (select code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$' from public.rewards
   where id = (select value::uuid from kept where name = 'nora_reward_a')),
  'the code is 6 characters from the code alphabet'
);
select ok(
  (select rw.starts_at >= now() + interval '4 hours'
     and (rw.starts_at at time zone 'America/Toronto')::date > (now() at time zone 'America/Toronto')::date
     and rw.starts_at <= now() + interval '25 hours'
   from public.rewards rw where rw.id = (select value::uuid from kept where name = 'nora_reward_a')),
  'it is for the next visit, not for this meal'
);
select is(
  (select private.reward_refusal(rw, 'America/Toronto')::text from public.rewards rw
   where rw.id = (select value::uuid from kept where name = 'nora_reward_a')),
  'not_valid_now', 'so staff cannot redeem it yet'
);
select is(
  (select private.reward_refusal(rw, 'America/Toronto')::text from (
     select (jsonb_populate_record(r, jsonb_build_object('starts_at', now() - interval '1 second'))).*
     from public.rewards r where r.id = (select value::uuid from kept where name = 'nora_reward_a')
   ) rw),
  null, 'and can from then on'
);
select is(
  (select expires_at - starts_at from public.rewards
   where id = (select value::uuid from kept where name = 'nora_reward_a')),
  interval '336 hours',
  'it expires 14 days of 24 hours after it can first be used'
);
select is(
  (select rules_snapshot from public.rewards
   where id = (select value::uuid from kept where name = 'nora_reward_a')),
  '{"kind":"welcome","minSpendCents":null,"dineInOnly":false,"validDays":null,"validTime":null,"expiryDays":14}'::jsonb,
  'the offer''s rules are copied into the reward in the RewardRules shape'
);
select is(
  (select source_qr_code from public.guest_restaurants
   where guest_id = (select value::uuid from kept where name = 'nora_guest')
     and restaurant_id = tests.uid('rest_a')),
  'TESTQRA2', 'Nora is now a guest of restaurant A, from the QR code she scanned'
);
select is(
  (select array_agg(channel || ' ' || granted || ' ' || wording_version || ' ' || source || ' ' || wording_text_hash
     order by channel)
   from public.consents where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  array[
    'sms true promo-sms-2026-12 web_claim 3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01',
    'email true promo-email-2026-12 web_claim 3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01'
  ],
  'the ticked box records consent for texts and emails, with the wording and its hash'
);
select is(
  (select array_agg(restaurant_id) from public.consents
   where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  array[tests.uid('rest_a'), tests.uid('rest_a')],
  'the consent is for restaurant A'
);
select is(
  (select m.status || ' ' || m.template_key || ' ' || m.automation_id || ' ' || (m.payload ->> 'reward_id') || ' ' || m.dedupe_key
   from public.messages m where m.guest_id = (select value::uuid from kept where name = 'nora_guest')),
  'scheduled welcome ' || tests.uid('automation_a') || ' ' || (select value from kept where name = 'nora_reward_a')
    || ' welcome:' || (select value from kept where name = 'nora_reward_a'),
  'the welcome message is queued as scheduled, once, with no phone number in it'
);

-- ---------------------------------------------------------------------------------------------
-- One gift per phone number per restaurant
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select is(
  public.claim_order_perks(tests.uid('nora 1'), 'app_claim') #>> '{perks,gift,reward_id}',
  (select value from kept where name = 'nora_reward_a'),
  'a second claim answers the gift already given'
);
select tests.place('nora 2', 'nora', 'rest_a', true);
select is(tests.gift('nora 2'), null, 'her next order there offers none');
select tests.move('nora 2', 'accepted');
select is(tests.gift('nora 2') || coalesce(array_length(tests.gave('nora 2'), 1)::text, ''), null, 'and gives none');

select tests.as_postgres();
select is(
  (select count(*)::int from public.rewards
   where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  1, 'no second reward is issued'
);
select is(
  (select count(*)::int from public.messages
   where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  1, 'no second welcome message is queued'
);
select is(
  (select count(*)::int from public.consents
   where guest_id = (select value::uuid from kept where name = 'nora_guest')),
  2, 'an unticked box on the second claim records nothing and takes nothing back'
);

-- Whatever became of the gift, it is not given again.
update public.rewards set status = 'expired'
where id = (select value::uuid from kept where name = 'nora_reward_a');
select tests.place('nora 3', 'nora', 'rest_a');
select tests.move('nora 3', 'accepted');
select tests.authenticate_as('nora');
select is(tests.gift('nora 3'), null, 'an expired welcome gift is not replaced');
select lives_ok(
  $$select public.claim_order_perks(tests.uid('nora 3'), 'web_claim', array['promo-sms-2026-12'])$$,
  'the order''s points are still hers to claim'
);
select is(tests.gave('nora 3'), null, 'and bring no gift');
select tests.as_postgres();
select is(
  (select count(*)::int from public.consents
   where guest_id = (select value::uuid from kept where name = 'nora_guest') and channel = 'sms'),
  2, 'a box ticked again is recorded again'
);

-- The app's own box covers notifications too.
select is(
  private.agreed_to_offers((select value::uuid from kept where name = 'nora_guest'), tests.uid('rest_a'), 'push'),
  false, 'a yes to texts and emails is none to notifications'
);
select tests.authenticate_as('nora');
select lives_ok(
  $$select public.claim_order_perks(tests.uid('nora 3'), 'app_claim',
    array['promo-app-push-2026-12', 'promo-app-sms-2026-12', 'promo-app-email-2026-12'])$$,
  'the box in the app is one yes for each of its channels'
);
select tests.as_postgres();
select is(
  (select array_agg(c.channel || ' ' || private.agreed_to_offers(c.guest_id, tests.uid('rest_a'), c.channel)
     order by c.channel)
   from public.consents c
   where c.guest_id = (select value::uuid from kept where name = 'nora_guest') and c.source = 'app_claim'),
  array['sms true', 'push true', 'email true'], 'notifications, texts and emails'
);

-- Restaurant B's gift went to an old account that had Nora's number.
select tests.place('nora b', 'nora', 'rest_b', true);
select tests.authenticate_as('nora');
select is(tests.gift('nora b'), null, 'a number whose gift went to another account is offered none');
select tests.move('nora b', 'accepted');
select is(tests.gave('nora b'), null, 'and gets no second one');

-- Gita already has restaurant A's welcome gift (the test world issued it).
select tests.move('order_g_a', 'accepted');
select is(tests.gave('order_g_a'), null, 'a gift issued before orders gave them counts too');

-- ---------------------------------------------------------------------------------------------
-- Restaurants and offers that cannot give a gift, and a guest without an email
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('milo');
select lives_ok(
  $$select public.complete_sign_up('Milo', null, 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'Milo signs up without an email'
);
select tests.place('milo 1', 'milo', 'rest_b', true);
select is(
  tests.gift('milo 1') || ' ' || tests.needs('milo 1'), 'offered email', 'the gift asks him for one'
);

select tests.as_postgres();
update public.offers set active = false where id = tests.uid('offer_b');
select tests.authenticate_as('milo');
select is(tests.gift('milo 1'), null, 'a restaurant without an active welcome offer has no gift');
select tests.as_postgres();
update public.offers set active = true, starts_at = now() + interval '1 day' where id = tests.uid('offer_b');
select tests.authenticate_as('milo');
select is(tests.gift('milo 1'), null, 'nor does one whose offer has not started yet');
select tests.as_postgres();
update public.offers set starts_at = null, ends_at = now() - interval '1 second', created_at = now() - interval '2 days'
where id = tests.uid('offer_b');
select tests.authenticate_as('milo');
select is(tests.gift('milo 1'), null, 'nor one whose offer has ended');

-- Restaurant B's welcome offer with rules, and its welcome automation off.
select tests.as_postgres();
update public.offers
set ends_at = null, min_spend_cents = 2500, dine_in_only = true, valid_days = array[2, 3, 4]::smallint[],
  valid_start_time = '11:30', valid_end_time = '15:00', expiry_days = 7
where id = tests.uid('offer_b');
update public.automations set enabled = false where id = tests.uid('automation_b');
select tests.move('milo 1', 'accepted');
select is(tests.gave('milo 1'), null, 'the kitchen takes his order, and the gift waits for the email');
select tests.authenticate_as('milo');
select is(tests.gift('milo 1') || ' ' || tests.needs('milo 1'), 'offered email', 'as the page still says');

-- ---------------------------------------------------------------------------------------------
-- save_my_email: the email a gift waits for
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.save_my_email('milo@example.test')$$, '42501', null, 'anon has no email to save'
);
select tests.as_service();
select throws_ok(
  $$select public.save_my_email('milo@example.test')$$,
  '42501', null, 'the service role cannot save one for someone'
);
select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.save_my_email('milo@example.test')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot save one'
);
select tests.authenticate_as('google_only');
select throws_ok(
  $$select public.save_my_email('gail@example.test')$$,
  '42501', 'Sign-up is not finished', 'nor can an account without a guest profile'
);

select tests.authenticate_as('milo');
select throws_ok(
  $$select public.save_my_email('milo at example')$$,
  '22023', 'A valid email address is required', 'an email without @ and a domain is refused'
);
select throws_ok(
  $$select public.save_my_email(repeat('m', 250) || '@example.test')$$,
  '22023', 'A valid email address is required', 'and one over 254 characters'
);
select throws_ok(
  $$select public.save_my_email('  ')$$,
  '22023', 'A valid email address is required', 'and an empty one'
);
select throws_ok(
  $$select public.save_my_email(null)$$,
  '22023', 'A valid email address is required', 'and none at all'
);
select lives_ok($$select public.save_my_email(' Milo@Example.TEST ')$$, 'Milo adds his email');
select is(tests.gift('milo 1'), 'given', 'and his gift is there');
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is null) from public.guests where user_id = tests.uid('milo')),
  'milo@example.test true', 'it is kept in lower case, unconfirmed'
);
select is(
  (select email from public.guests where id = (select value::uuid from kept where name = 'nora_guest')),
  'nora.b@example.test', 'and nobody else''s email changes'
);

select is(
  (select rules_snapshot from public.rewards where order_id = tests.uid('milo 1')),
  '{"kind":"welcome","minSpendCents":2500,"dineInOnly":true,"validDays":[2,3,4],"validTime":{"start":"11:30","end":"15:00"},"expiryDays":7}'::jsonb,
  'minimum spend, dine-in, days and hours are copied as RewardRules'
);
select is(
  (select expires_at - starts_at from public.rewards where order_id = tests.uid('milo 1')),
  interval '168 hours', 'it expires after the offer''s 7 days'
);
select is(
  (select source_qr_code from public.guest_restaurants g join public.guests gu on gu.id = g.guest_id
   where gu.user_id = tests.uid('milo') and g.restaurant_id = tests.uid('rest_b')),
  'TESTQRB2', 'the code on the order''s table is where he came from'
);
select is(
  (select count(*)::int from public.consents c join public.guests gu on gu.id = c.guest_id
   where gu.user_id = tests.uid('milo')),
  0, 'an email is no yes to offers'
);
select is(
  (select count(*)::int from public.messages m join public.guests gu on gu.id = m.guest_id
   where gu.user_id = tests.uid('milo')),
  0, 'no welcome message is queued while the restaurant''s welcome automation is off'
);
select is(
  (select count(distinct code)::int from public.rewards where restaurant_id = tests.uid('rest_b') and status = 'active'),
  (select count(*)::int from public.rewards where restaurant_id = tests.uid('rest_b') and status = 'active'),
  'active codes stay unique within a restaurant'
);

-- The terms may come last too: the app's first-name step, an order, then the rest of sign-up.
select tests.authenticate_as('zoe');
select lives_ok(
  $$select public.complete_sign_up('Zoe', 'zoe@example.test', 'terms-2026-12', 'privacy-2026-12', 'app_sign_up')$$,
  'Zoe finishes signing up'
);
select is(tests.gift('zoe 1'), 'given', 'and gets the gift her order earned before');

-- Signing up again changes only what is filled in.
select tests.authenticate_as('milo');
select lives_ok(
  $$select public.complete_sign_up('Milo', '', 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  'Milo signs up again and leaves the email out'
);
select tests.as_postgres();
select is(
  (select email from public.guests where user_id = tests.uid('milo')), 'milo@example.test',
  'the email he gave stays'
);

-- ---------------------------------------------------------------------------------------------
-- An order cancelled after the kitchen took it
-- ---------------------------------------------------------------------------------------------

select tests.move('milo 1', 'cancelled');
select is(tests.gave('milo 1'), array['void'], 'a cancelled order takes its gift back');
select tests.authenticate_as('milo');
select is(public.get_my_order_perks(tests.uid('milo 1')), null, 'and its page says nothing about one');
select tests.place('milo 2', 'milo', 'rest_b', true);
select is(tests.gift('milo 2'), 'coming', 'the next order brings it again');
select tests.move('milo 2', 'cancelled');
select is(tests.gave('milo 2'), null, 'one the kitchen never took gives none');
select tests.place('milo 3', 'milo', 'rest_b', true);
select tests.place('milo 4', 'milo', 'rest_b', true);
select tests.move('milo 3', 'accepted');
select tests.move('milo 4', 'accepted');
select is(tests.gift('milo 3') || ' ' || coalesce(tests.gift('milo 4'), 'none'), 'given none', 'two orders give one');
select tests.move('milo 3', 'cancelled');
select is(tests.gift('milo 4'), 'given', 'and when the first is cancelled, the other gives it');
select tests.as_postgres();
update public.rewards set status = 'redeemed', redeemed_at = now() where order_id = tests.uid('milo 4');
select tests.move('milo 4', 'cancelled');
select is(tests.gave('milo 4'), array['redeemed'], 'a gift already used stays used');
update public.rewards set status = 'active', redeemed_at = null where order_id = tests.uid('milo 4');

-- ---------------------------------------------------------------------------------------------
-- A first bill, for a guest who ordered with a waiter
-- ---------------------------------------------------------------------------------------------

create function tests.bill(p_name text, p_user text, p_restaurant text)
returns void
language sql
security definer
as $$
  insert into public.bills (id, restaurant_id, guest_id, request_id, amount_cents, currency, points)
  select tests.uid(p_name), tests.uid(p_restaurant), g.id, gen_random_uuid(), 2400, 'CAD', 240
  from public.guests g where g.user_id = tests.uid(p_user)
$$;

-- The rewards a bill gave.
create function tests.bill_gave(p_name text)
returns text[]
language sql
security definer
as $$
  select array_agg(rw.status::text order by rw.issued_at) from public.rewards rw
  where rw.bill_id = tests.uid(p_name)
$$;

update public.restaurants
set ordering_mode = 'loyalty_only', external_order_url = 'https://order.example.test'
where id = tests.uid('rest_b');
select tests.bill('zoe bill', 'zoe', 'rest_b');
select is(
  tests.bill_gave('zoe bill'), array['active'],
  'a first bill gives the gift, also at a restaurant that takes no orders through Abar'
);
select ok(
  (select rw.starts_at > now() + interval '3 hours' and rw.order_id is null
   from public.rewards rw where rw.bill_id = tests.uid('zoe bill')),
  'for the next visit too'
);
select tests.bill('zoe bill 2', 'zoe', 'rest_b');
select is(tests.bill_gave('zoe bill 2'), null, 'the second bill gives none');
select tests.bill('zoe bill a', 'zoe', 'rest_a');
select is(tests.bill_gave('zoe bill a'), null, 'nor does a bill where an order gave it before');
update public.bills set undone_at = now() where id = tests.uid('zoe bill');
select is(tests.bill_gave('zoe bill'), array['void'], 'a bill taken back takes its gift back');
select is(tests.bill_gave('zoe bill 2'), array['active'], 'and the other bill gives it instead');
update public.rewards set status = 'redeemed', redeemed_at = now()
where bill_id = tests.uid('zoe bill 2');
update public.bills set undone_at = now() where id = tests.uid('zoe bill 2');
select is(tests.bill_gave('zoe bill 2'), array['redeemed'], 'but not one already used');
update public.restaurants set ordering_mode = default, external_order_url = null
where id = tests.uid('rest_b');

-- ---------------------------------------------------------------------------------------------
-- Rewards cannot be written by clients
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select throws_ok(
  $$insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
    values (tests.uid('offer_a'), (select value::uuid from kept where name = 'nora_guest'), tests.uid('rest_a'),
      'ZZZ234', now() + interval '1 day', '{}')$$,
  '42501', null, 'a diner cannot issue a reward to themself'
);
select throws_ok(
  $$update public.rewards set status = 'active', expires_at = now() + interval '1 year'$$,
  '42501', null, 'a diner cannot revive or extend a reward'
);
select throws_ok(
  $$insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version, wording_text_hash, source)
    values ((select value::uuid from kept where name = 'nora_guest'), tests.uid('rest_b'), 'sms', true,
      'promo-sms-2026-12', repeat('0', 64), 'web_claim')$$,
  '42501', null, 'a diner cannot record a claim consent directly'
);

-- ---------------------------------------------------------------------------------------------
-- get_my_rewards
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$select * from public.get_my_rewards()$$, '42501', null, 'anon has no rewards to read');

select tests.authenticate_as_anonymous('anon_x');
select is((select count(*)::int from public.get_my_rewards()), 0, 'an anonymous session has no rewards');

select tests.authenticate_as('stranger');
select is((select count(*)::int from public.get_my_rewards()), 0, 'a signed-in stranger has no rewards');

select tests.authenticate_as('nora');
select is(
  (select array_agg(id::text || ' ' || status || ' ' || title || ' ' || restaurant_slug || ' ' || restaurant_name || ' ' || first_name)
   from public.get_my_rewards()),
  array[(select value from kept where name = 'nora_reward_a') || ' expired Welcome gift test-a Test Kitchen A Nora'],
  'Nora reads her own reward with its offer, restaurant and her first name, and nobody else''s'
);
select is(
  (select reward_description || ' ' || (rules_snapshot ->> 'expiryDays') from public.get_my_rewards()),
  'A free dessert 14',
  'with the reward''s description and rules'
);

select tests.authenticate_as('milo');
select is(
  (select array_agg(restaurant_slug || ' ' || status || ' ' || length(code) order by status) from public.get_my_rewards()),
  array['test-b active 6', 'test-b void 6', 'test-b void 6'],
  'Milo reads his reward at restaurant B, and the ones taken back'
);
select ok(
  (select bool_and(starts_at > now()) from public.get_my_rewards() where status = 'active'),
  'with when he can use it'
);

select tests.authenticate_as('guest_h');
select is(
  (select array_agg(restaurant_slug order by restaurant_slug) from public.get_my_rewards()),
  array['test-a', 'test-b'],
  'a guest with rewards at two restaurants reads both'
);
select is(
  (select array_agg(restaurant_slug || ' ' || currency || ' ' || timezone order by restaurant_slug)
   from public.get_my_rewards()),
  array['test-a CAD America/Toronto', 'test-b CAD America/Vancouver'],
  'each reward comes with its restaurant''s currency and time zone, for showing it offline'
);

-- Usable rewards come first.
select tests.as_postgres();
update public.rewards set status = 'redeemed', redeemed_at = now() where id = tests.uid('reward_guest_h_rest_a');
update public.rewards set issued_at = now() - interval '10 days' where id = tests.uid('reward_guest_h_rest_b');
select tests.authenticate_as('guest_h');
select is(
  (select array_agg(restaurant_slug || ' ' || status) from public.get_my_rewards()),
  array['test-b active', 'test-a redeemed'],
  'an active reward comes before a newer redeemed one'
);

select tests.as_postgres();
update public.restaurants set status = 'draft' where id = tests.uid('rest_b');
select tests.authenticate_as('guest_h');
select is(
  (select array_agg(restaurant_slug) from public.get_my_rewards()),
  array['test-a'],
  'rewards at a restaurant that is no longer public are not shown'
);

select tests.as_postgres();

select * from finish();
rollback;
