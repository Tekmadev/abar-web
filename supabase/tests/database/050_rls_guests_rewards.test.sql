-- Guests, consent, offers, rewards, points and referrals: allowed and denied writes, and the
-- append-only rules that hold even for server code.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(34);

-- ---------------------------------------------------------------------------------------------
-- guests
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  tests.rows($$update public.guests set first_name = 'Gitanjali', birthday_month = 3, birthday_day = 14
    where id = tests.uid('guest_g')$$),
  1, 'guest G updates their own profile'
);
select is(
  tests.rows($$update public.guests set first_name = 'Hacked' where id = tests.uid('guest_h')$$),
  0, 'guest G cannot update guest H'
);
select throws_ok(
  $$update public.guests set phone_e164 = '+14165550199' where id = tests.uid('guest_g')$$,
  '42501', null, 'a guest cannot change their verified phone number directly'
);
select throws_ok(
  $$update public.guests set birthday_month = 2, birthday_day = 30 where id = tests.uid('guest_g')$$,
  '23514', null, 'February 30 is not a birthday'
);
select throws_ok(
  $$update public.guests set dietary_prefs = array['vegan', 'not_a_tag'] where id = tests.uid('guest_g')$$,
  '23514', null, 'dietary preferences must be known tag codes'
);
select throws_ok(
  $$insert into public.guests (user_id, first_name, phone_e164)
    values (tests.uid('stranger'), 'S', '+14165550103')$$,
  '42501', null, 'guest rows are created by the claim function, not direct insert'
);

select tests.authenticate_as('owner_a');
select is(
  tests.visible('guests'), 0, 'restaurant members cannot read guest profiles directly'
);

-- ---------------------------------------------------------------------------------------------
-- consents: append-only for everyone
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
    wording_text_hash, source)
    values (tests.uid('guest_g'), tests.uid('rest_a'), 'sms', false, 'v1', repeat('a', 64), 'web_settings')$$,
  '42501', null, 'a guest records consent only through the claim and settings functions'
);
select is(
  (select granted from public.current_consents where restaurant_id = tests.uid('rest_a') and channel = 'sms'),
  true, 'guest G reads their current SMS consent for restaurant A'
);

select tests.as_service();
select lives_ok(
  $$insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
    wording_text_hash, source)
    values (tests.uid('guest_g'), tests.uid('rest_a'), 'sms', false, 'stop', repeat('b', 64), 'sms_stop')$$,
  'server code records a STOP reply'
);
select is(
  (select granted from public.current_consents
   where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a') and channel = 'sms'),
  false, 'the latest consent row wins'
);
select is(
  (select count(*)::int from public.consents where guest_id = tests.uid('guest_g')),
  2, 'the earlier consent is kept as history'
);
select throws_ok(
  $$update public.consents set granted = true where guest_id = tests.uid('guest_g')$$,
  '42501', 'consents is append-only', 'even server code cannot rewrite consent history'
);
select throws_ok(
  $$delete from public.consents where guest_id = tests.uid('guest_g')$$,
  '42501', 'consents is append-only', 'even server code cannot delete consent history'
);

-- ---------------------------------------------------------------------------------------------
-- offers (and the audit trail they leave)
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.offers set title = 'A sweet welcome' where id = tests.uid('offer_a')$$,
  '42501', null, 'owner A cannot change an offer directly'
);
select is(
  public.save_welcome_gift(tests.uid('rest_a'), jsonb_build_object(
    'title', 'A sweet welcome', 'description', 'A free dessert for two', 'min_spend_cents', null,
    'dine_in_only', true, 'expiry_days', 14
  )) ->> 'ok',
  'true', 'owner A changes their welcome gift'
);
select ok(
  exists (select 1 from public.audit_log where action = 'offer.update'
    and target_id = tests.uid('offer_a') and actor_user_id = tests.uid('owner_a')
    and details -> 'changed' ? 'reward_description'),
  'the change is in the audit log with who made it and what changed'
);
select throws_ok(
  $$update public.offers set active = false where id = tests.uid('offer_b')$$,
  '42501', null, 'owner A cannot edit restaurant B''s offer'
);
select throws_ok(
  $$insert into public.audit_log (restaurant_id, action) values (tests.uid('rest_a'), 'offer.fake')$$,
  '42501', null, 'members cannot write the audit log'
);

select tests.as_service();
select throws_ok(
  $$insert into public.offers (restaurant_id, kind, title, reward_description)
    values (tests.uid('rest_a'), 'welcome', 'Second welcome', 'Two welcomes')$$,
  '23505', null, 'a restaurant has one active welcome offer'
);
select throws_ok(
  $$delete from public.offers where id = tests.uid('offer_a')$$,
  '23503', null, 'an offer that issued rewards is deactivated, not deleted'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.offers (restaurant_id, kind, title, reward_description)
    values (tests.uid('rest_a'), 'custom', 'Free everything', 'All of it')$$,
  '42501', null, 'a guest cannot create offers'
);

-- ---------------------------------------------------------------------------------------------
-- rewards
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$update public.rewards set status = 'active', expires_at = now() + interval '1 year'$$,
  '42501', null, 'a guest cannot extend or reactivate their reward'
);

select tests.as_service();
select throws_ok(
  $$insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
    values (tests.uid('offer_a'), tests.uid('guest_h'), tests.uid('rest_a'), 'ABC234',
      now() + interval '14 days', '{}')$$,
  '23505', null, 'an active code is unique within a restaurant'
);
select lives_ok(
  $$insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
    values (tests.uid('offer_b'), tests.uid('guest_h'), tests.uid('rest_b'), 'ABC234',
      now() + interval '14 days', '{}')$$,
  'the same code may be active at another restaurant'
);
select throws_ok(
  $$insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
    values (tests.uid('offer_a'), tests.uid('guest_h'), tests.uid('rest_b'), 'KMN234',
      now() + interval '14 days', '{}')$$,
  '23503', null, 'a reward cannot pair one restaurant''s offer with another restaurant'
);
select throws_ok(
  $$insert into public.rewards (offer_id, guest_id, restaurant_id, code, expires_at, rules_snapshot)
    values (tests.uid('offer_a'), tests.uid('guest_h'), tests.uid('rest_a'), 'ABO123',
      now() + interval '14 days', '{}')$$,
  '23514', null, 'codes never use the ambiguous characters 0, O, 1, I, L or U'
);

-- ---------------------------------------------------------------------------------------------
-- points_ledger and the balance
-- ---------------------------------------------------------------------------------------------

select lives_ok(
  $$insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
    values (tests.uid('guest_g'), tests.uid('rest_a'), 5, 'visit'),
           (tests.uid('guest_g'), tests.uid('rest_a'), -12, 'redeem')$$,
  'server code adds and spends points'
);
select is(
  (select points_balance from public.guest_restaurants
   where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a')),
  (select sum(delta)::int from public.points_ledger
   where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a')),
  'the balance equals the sum of the ledger'
);
select throws_ok(
  $$insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
    values (tests.uid('guest_g'), tests.uid('rest_a'), -100, 'redeem')$$,
  '23514', null, 'a balance cannot go below zero'
);
select throws_ok(
  $$update public.points_ledger set delta = 1000$$,
  '42501', 'points_ledger is append-only', 'the ledger cannot be rewritten'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$update public.guest_restaurants set points_balance = 1000$$,
  '42501', null, 'a guest cannot write their balance'
);
select throws_ok(
  $$insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
    values (tests.uid('guest_g'), tests.uid('rest_a'), 1000, 'adjustment')$$,
  '42501', null, 'a guest cannot give themselves points'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
    values (tests.uid('guest_g'), tests.uid('rest_a'), 1000, 'adjustment')$$,
  '42501', null, 'owners adjust points only through a server function'
);

select tests.as_postgres();

select * from finish();
rollback;
