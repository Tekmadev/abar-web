-- Sign-up and the welcome gift: legal versions and acceptances, complete_sign_up, claim_welcome
-- (one gift per phone number per restaurant, the offers box, the welcome message) and
-- get_my_rewards. Allowed and denied cases for each, as anon, an anonymous session, a diner
-- before and after signing up, a diner whose number had another account, and the service role.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(119);

-- More people for this file (fictional 555-01xx numbers, stored without the plus like Supabase
-- Auth does): two new diners with confirmed phones, a Google account with no phone yet, and an
-- old account that once had Nora's number (it has a guest profile with that number, and a
-- welcome gift at restaurant B).
insert into auth.users (id, aud, role, email, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
values
  (tests.uid('nora'), 'authenticated', 'authenticated', null, '14165550130', now(), '{}', '{}',
    now(), now()),
  (tests.uid('milo'), 'authenticated', 'authenticated', null, '14165550132', now(), '{}', '{}',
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
-- claim_welcome before signing up
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim')$$,
  '42501', null, 'anon cannot claim'
);

select tests.as_service();
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim')$$,
  '42501', null, 'the service role cannot claim for someone'
);

select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'app_claim')$$,
  '42501', 'Not available to an anonymous session', 'an anonymous session cannot claim'
);

select tests.authenticate_as('google_only');
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim')$$,
  '42501', 'Phone number not confirmed', 'an account without a confirmed phone cannot claim'
);

select tests.authenticate_as('nora');
select is(
  (select result || ' ' || coalesce(reward_id::text, 'none') from public.claim_welcome('test-a', 'web_claim')),
  'sign_up_needed none',
  'a confirmed phone without a guest profile must sign up first'
);

select tests.authenticate_as('milo');
select lives_ok($$select public.ensure_guest('Milo')$$, 'Milo gives his first name in the app');
select is(
  (select result from public.claim_welcome('test-b', 'web_claim')),
  'sign_up_needed',
  'a guest who has not accepted the terms (the app''s first-name step) must finish signing up first'
);
select throws_ok(
  $$select public.save_my_email('milo@example.test')$$,
  '42501', 'Sign-up is not finished', 'nor can he leave an email before that'
);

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
-- claim_welcome: refused input
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_settings')$$,
  '22023', null, 'an unknown claim source is refused'
);
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim', array['push-2026-12'])$$,
  '22023', null, 'the push statement is not an offers box wording'
);
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim', array['promo-sms-2099-01'])$$,
  '22023', null, 'an unknown wording is refused'
);
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim', array['promo-sms-2026-12', 'promo-sms-2026-12'])$$,
  '22023', null, 'a channel is given once'
);
select throws_ok(
  $$select * from public.claim_welcome('test-a', 'web_claim', array['promo-sms-2026-12', 'push-2026-12'])$$,
  '22023', null, 'one wrong wording refuses the whole box'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.rewards r join public.guests g on g.id = r.guest_id
   where g.user_id = tests.uid('nora')),
  0, 'refused claims issue nothing'
);

-- ---------------------------------------------------------------------------------------------
-- claim_welcome: claimed
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select lives_ok(
  $$insert into kept select 'nora_claim', result || ' ' || reward_id
    from public.claim_welcome('TEST-A', 'web_claim', array['promo-sms-2026-12', 'promo-email-2026-12'], 'testqra2')$$,
  'a signed-up diner claims the welcome gift, with the offers box ticked and the table''s QR code'
);
insert into kept select 'nora_reward_a', split_part(value, ' ', 2) from kept where name = 'nora_claim';

select is(
  (select split_part(value, ' ', 1) from kept where name = 'nora_claim'), 'claimed',
  'the answer is claimed'
);

select tests.as_postgres();
select is(
  (select r.guest_id || ' ' || r.restaurant_id || ' ' || r.offer_id || ' ' || r.status
   from public.rewards r where r.id = (select value::uuid from kept where name = 'nora_reward_a')),
  (select value from kept where name = 'nora_guest') || ' ' || tests.uid('rest_a') || ' '
    || tests.uid('offer_a') || ' active',
  'the reward is Nora''s, at restaurant A, from its welcome offer, and active'
);
select ok(
  (select code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$' from public.rewards
   where id = (select value::uuid from kept where name = 'nora_reward_a')),
  'the code is 6 characters from the code alphabet'
);
select is(
  (select expires_at - issued_at from public.rewards
   where id = (select value::uuid from kept where name = 'nora_reward_a')),
  interval '336 hours',
  'it expires 14 days of 24 hours after it was issued'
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
-- claim_welcome: one gift per phone number per restaurant
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select is(
  (select result || ' ' || reward_id from public.claim_welcome('test-a', 'app_claim')),
  'already_claimed ' || (select value from kept where name = 'nora_reward_a'),
  'a second claim returns the reward already issued'
);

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

select tests.authenticate_as('nora');
select is(
  (select result || ' ' || reward_id from public.claim_welcome('test-a', 'web_claim', array['promo-sms-2026-12'])),
  'already_claimed ' || (select value from kept where name = 'nora_reward_a'),
  'an expired welcome gift is not replaced'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.consents
   where guest_id = (select value::uuid from kept where name = 'nora_guest') and channel = 'sms'),
  2, 'a box ticked again is recorded again'
);

-- Restaurant B's gift went to an old account that had Nora's number.
select tests.authenticate_as('nora');
select is(
  (select result || ' ' || coalesce(reward_id::text, 'none') from public.claim_welcome('test-b', 'web_claim', array['promo-sms-2026-12'])),
  'claimed_on_another_account none',
  'a number whose gift went to another account gets no second gift, and no sight of it'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.guest_restaurants
   where guest_id = (select value::uuid from kept where name = 'nora_guest') and restaurant_id = tests.uid('rest_b')),
  0, 'that claim makes no guest relationship'
);
select is(
  (select count(*)::int from public.consents
   where guest_id = (select value::uuid from kept where name = 'nora_guest') and restaurant_id = tests.uid('rest_b')),
  0, 'and records no consent'
);

-- Gita already has restaurant A's welcome gift (the test world issued it).
select tests.authenticate_as('guest_g');
select is(
  (select result || ' ' || reward_id from public.claim_welcome('test-a', 'app_claim')),
  'already_claimed ' || tests.uid('reward_guest_g_rest_a'),
  'a gift issued before the claim function existed counts too'
);

-- ---------------------------------------------------------------------------------------------
-- claim_welcome: restaurants and offers that cannot give a gift
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('nora');
select is(
  (select result || ' ' || coalesce(reward_id::text, 'none') from public.claim_welcome('test-d', 'web_claim')),
  'unavailable none', 'a draft restaurant gives no gift'
);
select is(
  (select result from public.claim_welcome('no-such-place', 'web_claim')),
  'unavailable', 'an unknown restaurant gives no gift, and the same answer as a draft'
);
select is(
  (select result from public.claim_welcome(null, 'web_claim')),
  'unavailable', 'a missing address gives no gift'
);

select tests.as_postgres();
update public.restaurants set status = 'paused' where id = tests.uid('rest_b');

select tests.authenticate_as('milo');
select lives_ok(
  $$select public.complete_sign_up('Milo', null, 'terms-2026-12', 'privacy-2026-12', 'web_sign_up')$$,
  'Milo signs up without an email'
);
select is(
  (select result from public.claim_welcome('test-b', 'web_claim')),
  'unavailable', 'a paused restaurant gives no gift'
);

select tests.as_postgres();
update public.restaurants set status = 'live' where id = tests.uid('rest_b');
update public.offers set active = false where id = tests.uid('offer_b');

select tests.authenticate_as('milo');
select is(
  (select result || ' ' || coalesce(reward_id::text, 'none') from public.claim_welcome('test-b', 'web_claim')),
  'no_offer none', 'a restaurant without an active welcome offer gives no gift'
);

select tests.as_postgres();
update public.offers set active = true, starts_at = now() + interval '1 day' where id = tests.uid('offer_b');
select tests.authenticate_as('milo');
select is(
  (select result from public.claim_welcome('test-b', 'web_claim')),
  'no_offer', 'an offer that has not started yet gives no gift'
);

select tests.as_postgres();
update public.offers set starts_at = null, ends_at = now() - interval '1 second', created_at = now() - interval '2 days'
where id = tests.uid('offer_b');
select tests.authenticate_as('milo');
select is(
  (select result from public.claim_welcome('test-b', 'web_claim')),
  'no_offer', 'an offer that has ended gives no gift'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.guest_restaurants g join public.guests gu on gu.id = g.guest_id
   where gu.user_id = tests.uid('milo')),
  0, 'no gift, no guest relationship'
);

-- Restaurant B's welcome offer with rules, and its welcome automation off.
update public.offers
set ends_at = null, min_spend_cents = 2500, dine_in_only = true, valid_days = array[2, 3, 4]::smallint[],
  valid_start_time = '11:30', valid_end_time = '15:00', expiry_days = 7
where id = tests.uid('offer_b');
update public.automations set enabled = false where id = tests.uid('automation_b');

select tests.authenticate_as('milo');
select lives_ok(
  $$insert into kept select 'milo_claim', result || ' ' || reward_id
    from public.claim_welcome('test-b', 'web_claim', '{}', 'TESTQRA2')$$,
  'Milo claims at restaurant B, box unticked, with restaurant A''s QR code'
);
select is(
  (select split_part(value, ' ', 1) from kept where name = 'milo_claim'), 'claimed', 'he gets the gift'
);

select tests.as_postgres();
select is(
  (select rules_snapshot from public.rewards where id = (select split_part(value, ' ', 2)::uuid from kept where name = 'milo_claim')),
  '{"kind":"welcome","minSpendCents":2500,"dineInOnly":true,"validDays":[2,3,4],"validTime":{"start":"11:30","end":"15:00"},"expiryDays":7}'::jsonb,
  'minimum spend, dine-in, days and hours are copied as RewardRules'
);
select is(
  (select expires_at - issued_at from public.rewards
   where id = (select split_part(value, ' ', 2)::uuid from kept where name = 'milo_claim')),
  interval '168 hours', 'it expires after the offer''s 7 days'
);
select is(
  (select coalesce(source_qr_code, 'none') from public.guest_restaurants g join public.guests gu on gu.id = g.guest_id
   where gu.user_id = tests.uid('milo') and g.restaurant_id = tests.uid('rest_b')),
  'none', 'another restaurant''s QR code is not recorded as the source'
);
select is(
  (select count(*)::int from public.consents c join public.guests gu on gu.id = c.guest_id
   where gu.user_id = tests.uid('milo')),
  0, 'an unticked box records no consent'
);
select is(
  (select count(*)::int from public.messages m join public.guests gu on gu.id = m.guest_id
   where gu.user_id = tests.uid('milo')),
  0, 'no welcome message is queued while the restaurant''s welcome automation is off'
);

select tests.as_postgres();
select is(
  (select count(distinct code)::int from public.rewards where restaurant_id = tests.uid('rest_b') and status = 'active'),
  (select count(*)::int from public.rewards where restaurant_id = tests.uid('rest_b') and status = 'active'),
  'active codes stay unique within a restaurant'
);

-- ---------------------------------------------------------------------------------------------
-- save_my_email: an email once the gift is there, if the guest likes
-- ---------------------------------------------------------------------------------------------

select is(
  (select email from public.guests where user_id = tests.uid('milo')), null,
  'Milo has his gift, and no email'
);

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
select tests.as_postgres();
select is(
  (select email || ' ' || (email_confirmed_at is null) from public.guests where user_id = tests.uid('milo')),
  'milo@example.test true', 'it is kept in lower case, unconfirmed'
);
select is(
  (select email from public.guests where id = (select value::uuid from kept where name = 'nora_guest')),
  'nora.b@example.test', 'and nobody else''s email changes'
);

-- The next restaurant's gift goes through sign-up again, with no email asked for.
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
  'A free dessert on your first visit 14',
  'with the reward''s description and rules'
);

select tests.authenticate_as('milo');
select is(
  (select array_agg(restaurant_slug || ' ' || status || ' ' || length(code)) from public.get_my_rewards()),
  array['test-b active 6'],
  'Milo reads his reward at restaurant B'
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
