-- W7: a restaurant sets rewards with a price in points, a guest picks one, and the points come off
-- their balance as they get an ordinary reward. (One purchase sent several times at the same
-- moment: scripts/redeem-race.mjs, which needs several connections.)
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(88);

insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
values (tests.uid('tablet_1'), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}',
  '{}', now(), now());
insert into public.devices (id, restaurant_id, label, auth_user_id) values
  (tests.uid('screen_1'), tests.uid('rest_a'), 'Counter', tests.uid('tablet_1'));

-- Gita has finished signing up (terms in the helpers, an email here). Hari has no email yet.
update public.guests set email = 'gita@example.test' where id = tests.uid('guest_g');
-- 10 points from the helpers, and 1490 more: 1500 at A.
insert into public.points_ledger (guest_id, restaurant_id, delta, reason)
values (tests.uid('guest_g'), tests.uid('rest_a'), 1490, 'adjustment');

create temp table answers (name text primary key, answer jsonb);
grant all on answers to anon, authenticated;

create function tests.answer(p_name text, p_path text)
returns text
language sql
as $$ select answer #>> p_path::text[] from answers where name = p_name $$;

create function tests.balance(p_guest text, p_restaurant text)
returns int
language sql
security definer
as $$
  select points_balance from public.guest_restaurants
  where guest_id = tests.uid(p_guest) and restaurant_id = tests.uid(p_restaurant)
$$;

-- save_points_reward() with the form's starting values, for a new reward.
create function tests.add_reward(p_restaurant text, p_title text, p_price int default 1000)
returns jsonb
language sql
as $$
  select public.save_points_reward(tests.uid(p_restaurant), null, p_title, '', p_price, null, false, null, 30)
$$;

-- What save_points_reward() answers to values it does not take.
create function tests.refused(p_title text, p_details text, p_price int, p_min int, p_days smallint[], p_expiry int)
returns text
language sql
as $$
  select public.save_points_reward(tests.uid('rest_a'), null, p_title, p_details, p_price, p_min, false, p_days, p_expiry)
    ->> 'error'
$$;

-- claim_points_reward() for a reward an owner added, by the name of that answer.
create function tests.claim(p_reward text, p_price int, p_request text)
returns jsonb
language sql
as $$
  select public.claim_points_reward(tests.answer(p_reward, '{reward,id}')::uuid, p_price, tests.uid(p_request))
$$;

-- ---------------------------------------------------------------------------------------------
-- The owner's list
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.get_points_rewards(tests.uid('rest_a')),
  '{"currency":"CAD","timezone":"America/Toronto","cents_per_point":10,"rewards":[]}'::jsonb,
  'a restaurant starts with no rewards for points; its welcome gift is not one'
);
insert into answers values ('coffee', tests.add_reward('rest_a', E'  Free \n coffee '));
select is(tests.answer('coffee', '{ok}'), 'true', 'an owner adds one');
select is(
  (select answer -> 'reward' from answers where name = 'coffee') - 'id',
  '{"title":"Free coffee","description":"","photo_path":null,"points_price":1000,
    "min_spend_cents":null,"dine_in_only":false,"valid_days":null,"valid_time":null,
    "expiry_days":30,"active":true,"claimed_count":0,"redeemed_count":0}'::jsonb,
  'with its name tidied, on offer at once'
);
select tests.authenticate_as('manager_a');
insert into answers values ('dinner', public.save_points_reward(
  tests.uid('rest_a'), null, 'Dinner for two', 'Any two mains.', 5000, 2000, true,
  array[1, 2, 3]::smallint[], 60));
select is(
  (select answer -> 'reward' from answers where name = 'dinner')
    - array['id', 'photo_path', 'valid_time', 'active', 'claimed_count', 'redeemed_count'],
  '{"title":"Dinner for two","description":"Any two mains.","points_price":5000,
    "min_spend_cents":2000,"dine_in_only":true,"valid_days":[1,2,3],"expiry_days":60}'::jsonb,
  'a manager adds another, with every rule'
);
insert into answers values ('cake', tests.add_reward('rest_a', 'Free cake', 1500));
select is(
  (select jsonb_agg(r ->> 'title') from jsonb_array_elements(public.get_points_rewards(tests.uid('rest_a')) -> 'rewards') r),
  '["Free coffee","Free cake","Dinner for two"]'::jsonb, 'the list goes from the cheapest up'
);

select is(tests.refused(' ', '', 1000, null, null, 30), 'invalid_title', 'a reward needs a name');
select is(tests.refused(null, '', 1000, null, null, 30), 'invalid_title', 'not a missing one');
select is(tests.refused(repeat('x', 81), '', 1000, null, null, 30), 'invalid_title', 'of at most 80 characters');
select is(tests.refused('Tea', repeat('x', 301), 1000, null, null, 30), 'invalid_details', 'details of at most 300');
select is(tests.refused('Tea', '', 0, null, null, 30), 'invalid_price', 'a reward is never free');
select is(tests.refused('Tea', '', null, null, null, 30), 'invalid_price', 'nor without a price');
select is(tests.refused('Tea', '', 100001, null, null, 30), 'invalid_price', 'and 100,000 points is the most');
select is(tests.refused('Tea', '', 1000, 0, null, 30), 'invalid_min_spend', 'a minimum spend is more than nothing');
select is(tests.refused('Tea', '', 1000, 500001, null, 30), 'invalid_min_spend', 'and at most 5,000');
select is(tests.refused('Tea', '', 1000, null, '{}', 30), 'invalid_days', 'some day is needed');
select is(tests.refused('Tea', '', 1000, null, '{1,1}', 30), 'invalid_days', 'each once');
select is(tests.refused('Tea', '', 1000, null, '{7}', 30), 'invalid_days', 'and of the week');
select is(tests.refused('Tea', '', 1000, null, array[1, null]::smallint[], 30), 'invalid_days', 'none missing');
select is(tests.refused('Tea', '', 1000, null, null, 0), 'invalid_expiry', 'a guest has at least a day');
select is(tests.refused('Tea', '', 1000, null, null, 366), 'invalid_expiry', 'and at most a year');
select is(tests.refused('Tea', '', 1000, null, null, null), 'invalid_expiry', 'never an open end');

insert into answers values ('every_day', public.save_points_reward(
  tests.uid('rest_a'), tests.answer('cake', '{reward,id}')::uuid, 'Free cake', 'Any slice.', 1600,
  null, false, '{6,5,4,3,2,1,0}', 30));
select is(tests.answer('every_day', '{reward,points_price}'), '1600', 'a reward can change');
select is(tests.answer('every_day', '{reward,valid_days}'), null, 'every day of the week is no rule at all');

select throws_ok(
  $$ select tests.add_reward('rest_b', 'Free tea') $$, '42501', null, 'nobody adds one to a restaurant they do not run'
);
select throws_ok(
  $$ select public.get_points_rewards(tests.uid('rest_b')) $$, '42501', null, 'or reads its list'
);
select tests.authenticate_as('owner_b');
select is(
  public.save_points_reward(tests.uid('rest_b'), tests.answer('coffee', '{reward,id}')::uuid, 'Mine', '', 1, null, false, null, 30) ->> 'error',
  'not_found', 'another restaurant''s reward is unknown here'
);
select is(
  public.set_points_reward_active(tests.answer('coffee', '{reward,id}')::uuid, false) ->> 'error',
  'not_found', 'and cannot be stopped from here'
);
insert into answers values ('tea_b', tests.add_reward('rest_b', 'Free tea', 10));
select tests.authenticate_as('guest_g');
select throws_ok($$ select tests.add_reward('rest_a', 'Free tea') $$, '42501', null, 'a guest adds none');
select tests.as_anon();
select throws_ok($$ select public.get_points_rewards(tests.uid('rest_a')) $$, '42501', null, 'nor does someone signed out');

select tests.authenticate_as('owner_a');
select is(
  public.set_points_reward_active(tests.uid('offer_a'), false) ->> 'error', 'not_found',
  'the welcome gift is not changed as a reward for points'
);
select throws_ok(
  $$ update public.offers set points_price = 1 where id = tests.uid('offer_a') $$, '42501', null,
  'no client writes a price in the table'
);
select tests.as_postgres();
select throws_ok(
  $$ update public.offers set points_price = 1 where id = tests.uid('offer_a') $$, '23514', null,
  'and only a custom offer can have one'
);
select throws_ok(
  $$ update public.offers set reward_description = '' where id = tests.uid('offer_a') $$, '23514', null,
  'other offers still say what the guest gets'
);

-- ---------------------------------------------------------------------------------------------
-- What a guest sees
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
insert into answers values ('points', public.get_my_points());
select is(jsonb_array_length((select answer from answers where name = 'points')), 1, 'a guest sees the restaurants they joined');
select is(
  (select answer -> 0 from answers where name = 'points') - array['rewards', 'logo_path', 'theme', 'page_theme'],
  '{"slug":"test-a","name":"Test Kitchen A","status":"live","currency":"CAD",
    "timezone":"America/Toronto","points_balance":1500,"cents_per_point":10}'::jsonb,
  'with their points there'
);
select is(
  (select jsonb_agg(r - 'id') from answers, jsonb_array_elements(answer #> '{0,rewards}') r where name = 'points'),
  '[{"title":"Free coffee","description":"","photo_path":null,"points_price":1000,"min_spend_cents":null,
     "dine_in_only":false,"valid_days":null,"valid_time":null,"expiry_days":30},
    {"title":"Free cake","description":"Any slice.","photo_path":null,"points_price":1600,"min_spend_cents":null,
     "dine_in_only":false,"valid_days":null,"valid_time":null,"expiry_days":30},
    {"title":"Dinner for two","description":"Any two mains.","photo_path":null,"points_price":5000,
     "min_spend_cents":2000,"dine_in_only":true,"valid_days":[1,2,3],"valid_time":null,"expiry_days":60}]'::jsonb,
  'and what they can get, cheapest first, without how many others did'
);
select is(public.get_my_points('TEST-B') #>> '{0,points_balance}', '0', 'a restaurant they have not joined shows no points');
select is(public.get_my_points('test-b') #>> '{0,rewards,0,title}', 'Free tea', 'and its rewards');
select is(public.get_my_points('test-d'), '[]'::jsonb, 'a draft restaurant shows nothing');
select is(public.get_my_points('nowhere'), '[]'::jsonb, 'nor does an unknown one');
select tests.authenticate_as('stranger');
select is(public.get_my_points(), '[]'::jsonb, 'an account without a guest profile has no points');
select tests.as_anon();
select throws_ok('select public.get_my_points()', '42501', null, 'someone signed out asks in vain');

-- ---------------------------------------------------------------------------------------------
-- Getting one
-- ---------------------------------------------------------------------------------------------

select throws_ok($$ select tests.claim('coffee', 1000, 'buy_1') $$, '42501', null, 'someone signed out gets none');
select tests.authenticate_as('stranger');
select is(tests.claim('coffee', 1000, 'buy_1') ->> 'error', 'sign_up_needed', 'nor does an account without a guest profile');
select tests.authenticate_as('guest_h');
select is(tests.claim('coffee', 1000, 'buy_1') ->> 'error', 'sign_up_needed', 'nor a guest who has not finished signing up');
select tests.authenticate_as('guest_g');
select is(
  tests.claim('cake', 1600, 'buy_1'),
  '{"ok":false,"error":"not_enough_points","points_balance":1500,"points_price":1600}'::jsonb,
  'too few points'
);
select is(tests.claim('tea_b', 10, 'buy_1') ->> 'points_balance', '0', 'points at one restaurant buy nothing at another');
select is(
  tests.claim('coffee', 900, 'buy_1'), '{"ok":false,"error":"price_changed","points_price":1000}'::jsonb,
  'a price the guest did not see is never taken'
);
select is(public.claim_points_reward(tests.uid('offer_a'), null, tests.uid('buy_1')) ->> 'error', 'unavailable', 'the welcome gift is not for sale');
select is(public.claim_points_reward(gen_random_uuid(), 1000, tests.uid('buy_1')) ->> 'error', 'unavailable', 'nor is something unknown');
select throws_ok(
  $$ select public.claim_points_reward(tests.answer('coffee', '{reward,id}')::uuid, 1000, null) $$, '22023', null,
  'a purchase has an id'
);
select is(tests.balance('guest_g', 'rest_a'), 1500, 'none of that costs a point');

insert into answers values ('bought', tests.claim('coffee', 1000, 'buy_1'));
select is(tests.answer('bought', '{ok}'), 'true', 'with enough points the guest gets it');
select is(tests.answer('bought', '{points_balance}'), '500', 'and 1,000 points are gone');
select is(
  (select answer -> 'reward' from answers where name = 'bought'),
  (select to_jsonb(r) from public.get_my_rewards() r where r.points_spent is not null),
  'the answer holds the reward as get_my_rewards() has it'
);
select is(
  (select row(r.title, r.reward_description, r.status, r.points_spent, (r.expires_at - r.issued_at)::text, r.rules_snapshot)::text
   from public.get_my_rewards() r where r.points_spent is not null),
  row('Free coffee', '', 'active', 1000, '30 days',
    '{"kind":"custom","minSpendCents":null,"dineInOnly":false,"validDays":null,"validTime":null,"expiryDays":30}'::jsonb)::text,
  'an ordinary reward, of a kind every app knows'
);
select is(tests.claim('coffee', 1000, 'buy_1'), (select answer from answers where name = 'bought'), 'sent again it is the same reward');
select is(tests.balance('guest_g', 'rest_a'), 500, 'and takes nothing more');
select throws_ok($$ select tests.claim('cake', 1600, 'buy_1') $$, '22023', null, 'one id never buys two things');
select is(tests.claim('coffee', 1000, 'buy_2') ->> 'error', 'not_enough_points', 'a second one needs points of its own');
select is(
  (select row(l.delta, l.reason, l.reward_id = (tests.answer('bought', '{reward,id}'))::uuid)::text
   from public.points_ledger l where l.reason = 'redeem'),
  row(-1000, 'redeem', true)::text, 'the guest''s history says where the points went'
);
select throws_ok(
  $$ insert into public.points_ledger (guest_id, restaurant_id, delta, reason) values (tests.uid('guest_g'), tests.uid('rest_a'), 5000, 'adjustment') $$,
  '42501', null, 'nobody writes their own'
);

-- Another guest cannot use Gita's request id to see her reward.
select tests.as_postgres();
update public.guests set email = 'hari@example.test' where id = tests.uid('guest_h');
select tests.authenticate_as('guest_h');
select is(tests.claim('coffee', 1000, 'buy_1') ->> 'error', 'not_enough_points', 'a request id is the guest''s own');

-- ---------------------------------------------------------------------------------------------
-- What an owner changes later
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select public.save_points_reward(tests.uid('rest_a'), tests.answer('coffee', '{reward,id}')::uuid, 'Free muffin', '', 400, 1000, true, '{1}', 7);
select tests.authenticate_as('guest_g');
select is(
  (select row(r.title, r.rules_snapshot ->> 'dineInOnly')::text from public.get_my_rewards() r where r.points_spent is not null),
  row('Free coffee', 'false')::text, 'a reward the guest holds keeps its words and rules'
);
select tests.authenticate_as('owner_a');
insert into answers values ('stopped', public.set_points_reward_active(tests.answer('coffee', '{reward,id}')::uuid, false));
select is(
  (select row(answer #>> '{reward,active}', answer #>> '{reward,claimed_count}', answer #>> '{reward,redeemed_count}')::text from answers where name = 'stopped'),
  row('false', '1', '0')::text, 'an owner stops offering one, and sees that a guest has it'
);
select is(
  public.get_points_rewards(tests.uid('rest_a')) #>> '{rewards,2,title}', 'Free muffin', 'it moves below the ones on offer'
);
select throws_ok(
  $$ delete from public.offers where id = tests.answer('coffee', '{reward,id}')::uuid $$, '42501', null,
  'an owner stops a reward, and cannot delete it'
);
select tests.as_postgres();
select throws_ok(
  $$ delete from public.offers where id = tests.answer('coffee', '{reward,id}')::uuid $$, '23503', null,
  'a reward that guests hold cannot be deleted, not even by server code'
);
select tests.authenticate_as('guest_g');
select is(tests.claim('coffee', 400, 'buy_3') ->> 'error', 'unavailable', 'a stopped reward cannot be had');
select is(
  (select jsonb_agg(r ->> 'title') from jsonb_array_elements(public.get_my_points() #> '{0,rewards}') r),
  '["Free cake","Dinner for two"]'::jsonb, 'or seen'
);
select is(tests.claim('coffee', 1000, 'buy_1') ->> 'ok', 'true', 'but what was bought still answers');

select tests.authenticate_as('owner_a');
select is(
  (select count(*)::int from generate_series(1, 18) n where tests.add_reward('rest_a', 'Treat ' || n) ->> 'ok' = 'true'),
  18, 'a restaurant offers up to 20'
);
select is(tests.add_reward('rest_a', 'One more') ->> 'error', 'too_many', 'and no more');
select is(
  public.set_points_reward_active(tests.answer('coffee', '{reward,id}')::uuid, true) ->> 'error', 'too_many',
  'also when bringing one back'
);
select public.set_points_reward_active(tests.answer('cake', '{reward,id}')::uuid, false);
select is(
  public.set_points_reward_active(tests.answer('coffee', '{reward,id}')::uuid, true) #>> '{reward,active}', 'true',
  'which works once there is room'
);
select ok(
  exists (select 1 from public.audit_log where action = 'offer.update' and target_id = tests.answer('coffee', '{reward,id}')::uuid),
  'changes are in the audit log'
);

-- A reward with an end date, and a paused restaurant.
select tests.as_postgres();
update public.offers set ends_at = now() - interval '1 minute' where id = tests.answer('coffee', '{reward,id}')::uuid;
select tests.authenticate_as('guest_g');
select is(tests.claim('coffee', 400, 'buy_4') ->> 'error', 'unavailable', 'a reward that ended cannot be had');
select tests.as_postgres();
update public.offers set ends_at = null where id = tests.answer('coffee', '{reward,id}')::uuid;
update public.restaurants set status = 'paused' where id = tests.uid('rest_a');
select tests.authenticate_as('guest_g');
select is(tests.claim('coffee', 400, 'buy_4') ->> 'error', 'unavailable', 'nor anything at a paused restaurant');
select is(
  (select row(p #>> '{0,points_balance}', p #> '{0,rewards}')::text from public.get_my_points() p),
  row('500', '[]'::jsonb)::text, 'where the points stay'
);
select tests.as_postgres();
update public.restaurants set status = 'live' where id = tests.uid('rest_a');

-- ---------------------------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select public.add_staff(tests.uid('rest_a'), 'Ana', '4827');
select tests.authenticate_as_anonymous('tablet_1');
select public.unlock_redeem('4827');
insert into answers values ('check', public.check_reward(tests.answer('bought', '{reward,code}')));
select is(
  (select row(answer #>> '{reward,title}', answer #>> '{reward,description}', answer #>> '{reward,points_spent}')::text
   from answers where name = 'check'),
  row('Free coffee', '', '1000')::text, 'staff see what to give, and that it was paid for with points'
);
insert into answers values ('redeemed', public.redeem_reward(tests.answer('bought', '{reward,code}'), true));
select is(tests.answer('redeemed', '{ok}'), 'true', 'and redeem it like any other');
select is(public.get_redeem_screen() #>> '{today,0,reward}', 'Free coffee', 'the activity names it');
select is(public.check_reward('ABC234') #>> '{reward,points_spent}', null, 'a gift cost no points');
select is(public.check_reward('ABC234') #>> '{reward,description}', 'A free dessert on your first visit', 'and says what it is, as before');
select tests.authenticate_as('owner_a');
select is(
  (select r ->> 'redeemed_count' from jsonb_array_elements(public.get_points_rewards(tests.uid('rest_a')) -> 'rewards') r
   where r ->> 'id' = tests.answer('coffee', '{reward,id}')),
  '1', 'and the owner sees it was used'
);

-- A guest who leaves takes their points and rewards along.
select tests.as_postgres();
select set_config('abar.allow_append_only_change', 'on', true);
select lives_ok($$ delete from public.orders where guest_id = tests.uid('guest_g') $$, 'a guest''s orders go first');
select lives_ok($$ delete from public.guests where id = tests.uid('guest_g') $$, 'and then the guest, with the reward they bought');
select is(
  (select count(*)::int from public.points_ledger where guest_id = tests.uid('guest_g')), 0, 'and its line in the ledger'
);

select * from finish();
rollback;
