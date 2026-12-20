-- W7: owners and managers give people PINs; a staff member unlocks the restaurant's Orders screen
-- with theirs, checks a guest's code and redeems it once. Wrong PINs and unknown codes run into a
-- limit, every try is kept, and a visit earns points once a day.
-- (Two screens redeeming one code at the same moment: scripts/redeem-race.mjs, which needs two
-- connections.)
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(153);

-- The Orders screens in this file: two at A, one at B, each an anonymous session.
insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
select tests.uid(t), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}', '{}',
  now(), now()
from unnest(array['tablet_1', 'tablet_2', 'tablet_b', 'tablet_old']) t;

insert into public.devices (id, restaurant_id, label, auth_user_id) values
  (tests.uid('screen_1'), tests.uid('rest_a'), 'Kitchen', tests.uid('tablet_1')),
  (tests.uid('screen_2'), tests.uid('rest_a'), 'Bar', tests.uid('tablet_2')),
  (tests.uid('screen_old'), tests.uid('rest_a'), 'Pass', tests.uid('tablet_old')),
  (tests.uid('screen_b'), tests.uid('rest_b'), 'Kitchen', tests.uid('tablet_b'));

create temp table answers (name text primary key, answer jsonb);
grant all on answers to anon, authenticated;

-- A reward of guest G at A with these rules, for the cases below.
create function tests.reward(
  p_name text, p_code text, p_rules jsonb default '{}',
  p_expires_at timestamptz default now() + interval '14 days', p_guest text default 'guest_g'
)
returns void
language sql
as $$
  insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, issued_at, expires_at,
    rules_snapshot)
  values (tests.uid(p_name), tests.uid('offer_a'), tests.uid(p_guest), tests.uid('rest_a'), p_code,
    now() - interval '30 days', p_expires_at,
    '{"kind":"welcome","minSpendCents":null,"dineInOnly":false,"validDays":null,"validTime":null,"expiryDays":14}'::jsonb
      || p_rules);
$$;

-- The attempts kept on a screen with this result.
create function tests.attempts(p_screen text, p_result text)
returns int
language sql
security definer
as $$
  select count(*)::int from public.redemption_attempts a
  where a.device_id = tests.uid(p_screen) and a.result::text = p_result
$$;

-- ---------------------------------------------------------------------------------------------
-- Which PINs are allowed
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(p order by p) from unnest(array['4827', '48271', '482713', '482', '4827139', '48a7', '', ' 4827']) p
   where private.is_staff_pin(p)),
  array['4827', '48271', '482713'],
  'a PIN is 4 to 6 digits'
);
select ok(not private.is_staff_pin(null), 'and never missing');
select is(
  (select array_agg(p order by p) from unnest(array['0000', '777777', '1234', '456789', '9876', '3210', '1235', '2580', '1221', '0987']) p
   where private.is_easy_pin(p)),
  array['0000', '1234', '3210', '456789', '777777', '9876'],
  'one digit repeated and straight runs are too easy'
);

-- ---------------------------------------------------------------------------------------------
-- Adding people
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
insert into answers values ('ana', public.add_staff(tests.uid('rest_a'), '  Ana  ', '4827'));
select is((select answer ->> 'ok' from answers where name = 'ana'), 'true', 'an owner adds someone');
select is((select answer #>> '{staff,name}' from answers where name = 'ana'), 'Ana', 'with their name trimmed');
select is((select answer #>> '{staff,has_pin}' from answers where name = 'ana'), 'true', 'and a PIN');
select ok(
  (select answer::text not like '%4827%' and answer::text not like '%$2%' from answers where name = 'ana'),
  'the answer holds neither the PIN nor its hash'
);

select tests.authenticate_as('manager_a');
insert into answers values ('luca', public.add_staff(tests.uid('rest_a'), 'Luca', '190254'));
select is((select answer ->> 'ok' from answers where name = 'luca'), 'true', 'a manager adds someone too, with 6 digits');

select is(public.add_staff(tests.uid('rest_a'), ' ', '5091') ->> 'error', 'invalid_name', 'a name is needed');
select is(public.add_staff(tests.uid('rest_a'), repeat('x', 61), '5091') ->> 'error', 'invalid_name', 'of at most 60 characters');
select is(public.add_staff(tests.uid('rest_a'), 'Priya', '509') ->> 'error', 'invalid_pin', 'three digits are too few');
select is(public.add_staff(tests.uid('rest_a'), 'Priya', null) ->> 'error', 'invalid_pin', 'no PIN is refused');
select is(public.add_staff(tests.uid('rest_a'), 'Priya', '4321') ->> 'error', 'easy_pin', 'an easy PIN is refused');
select is(public.add_staff(tests.uid('rest_a'), 'Priya', '4827') ->> 'error', 'pin_taken', 'a colleague''s PIN is refused');

select throws_ok(
  $$ select public.add_staff(tests.uid('rest_b'), 'Priya', '5091') $$,
  '42501', null, 'nobody adds people to a restaurant they do not run'
);
select tests.authenticate_as('owner_b');
select is(
  public.add_staff(tests.uid('rest_b'), 'Bo', '4827') ->> 'ok', 'true',
  'another restaurant may use the same PIN'
);
select tests.authenticate_as('guest_g');
select throws_ok(
  $$ select public.add_staff(tests.uid('rest_a'), 'Priya', '5091') $$,
  '42501', null, 'a diner cannot add people'
);
select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$ select public.add_staff(tests.uid('rest_a'), 'Priya', '5091') $$,
  '42501', null, 'nor an anonymous token, whatever account it names'
);
select tests.authenticate_as_anonymous('tablet_1');
select throws_ok(
  $$ select public.add_staff(tests.uid('rest_a'), 'Priya', '5091') $$,
  '42501', null, 'nor the Orders screen itself'
);
select tests.as_anon();
select throws_ok(
  $$ select public.add_staff(tests.uid('rest_a'), 'Priya', '5091') $$,
  '42501', null, 'nor someone signed out'
);
select tests.as_service();
select throws_ok(
  $$ select public.add_staff(tests.uid('rest_a'), 'Priya', '5091') $$,
  '42501', null, 'nor the service role, which is nobody''s staff'
);

select tests.as_postgres();
select ok(
  (select pin_hash ~ '^\$2[abxy]\$08\$' from public.staff where id = (select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')),
  'only a bcrypt hash of the PIN is kept'
);
select is(
  (select count(*)::int from public.audit_log where action = 'staff.added' and restaurant_id = tests.uid('rest_a')),
  2, 'the audit log records each person added'
);
select ok(
  not exists (select 1 from public.audit_log where details::text ~ '4827|190254'), 'and never a PIN'
);

-- Fifty people at most.
insert into public.staff (restaurant_id, display_name, active)
select tests.uid('rest_b'), 'Helper ' || n, true from generate_series(1, 48) n;
select tests.authenticate_as('owner_b');
select is(public.add_staff(tests.uid('rest_b'), 'One more', '7302') ->> 'error', 'too_many', 'a restaurant has at most 50 people');
select tests.as_postgres();
delete from public.staff where display_name like 'Helper %';

-- ---------------------------------------------------------------------------------------------
-- The redeem screen, locked
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(public.get_redeem_screen(), null, 'a diner has no redeem screen');
select is(public.unlock_redeem('4827') ->> 'error', 'signed_out', 'and unlocks nothing');
select is(public.check_reward('ABC234') ->> 'error', 'signed_out', 'checks nothing');
select is(public.redeem_reward('ABC234') ->> 'error', 'signed_out', 'and redeems nothing, not even their own reward');
select tests.authenticate_as('owner_a');
select is(public.redeem_reward('ABC234') ->> 'error', 'signed_out', 'an owner redeems on their screen, with a PIN');
select tests.as_anon();
select throws_ok($$ select public.redeem_reward('ABC234') $$, '42501', null, 'signed-out callers cannot ask');
select throws_ok($$ select public.unlock_redeem('4827') $$, '42501', null, 'nor try PINs');

select tests.authenticate_as_anonymous('tablet_1');
insert into answers values ('locked', public.get_redeem_screen());
select is((select answer #>> '{restaurant,slug}' from answers where name = 'locked'), 'test-a', 'an Orders screen has its restaurant''s redeem screen');
select is((select answer -> 'staff' from answers where name = 'locked'), 'null'::jsonb, 'locked at first');
select is((select answer ->> 'staff_ready' from answers where name = 'locked'), 'true', 'with people who can unlock it');
select is((select answer -> 'today' from answers where name = 'locked'), '[]'::jsonb, 'and no guests'' names while locked');
select is(public.check_reward('ABC234') ->> 'error', 'locked', 'a locked screen checks no code');
select is(public.redeem_reward('ABC234') ->> 'error', 'locked', 'and redeems none');
select is(public.lock_redeem(), false, 'locking it again changes nothing');

-- ---------------------------------------------------------------------------------------------
-- Unlocking with a PIN
-- ---------------------------------------------------------------------------------------------

insert into answers values ('wrong', public.unlock_redeem('9999'));
select is((select answer ->> 'error' from answers where name = 'wrong'), 'invalid_pin', 'a wrong PIN is refused');
select is((select answer ->> 'tries_left' from answers where name = 'wrong'), '4', 'with the tries left');
select is(public.unlock_redeem('12') ->> 'tries_left', '3', 'something that is no PIN counts as a try');
select is(tests.attempts('screen_1', 'invalid_pin'), 2, 'each wrong PIN is kept');
select tests.as_postgres();
select ok(
  not exists (
    select 1 from public.redemption_attempts
    where device_id = tests.uid('screen_1') and code_tried <> ''
  ),
  'but not which one was tried'
);

select tests.authenticate_as_anonymous('tablet_1');
insert into answers values ('unlocked', public.unlock_redeem('4827'));
select is((select answer #>> '{staff,name}' from answers where name = 'unlocked'), 'Ana', 'a right PIN says who it is');
select is(public.get_redeem_screen() #>> '{staff,name}', 'Ana', 'and the screen stays unlocked for them');
select tests.authenticate_as_anonymous('tablet_2');
select is(public.get_redeem_screen() -> 'staff', 'null'::jsonb, 'only that screen');
select tests.as_postgres();
select ok(
  (select last_used_at is not null from public.staff where id = (select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')),
  'the owner sees when they were last here'
);

-- The limit: the fifth wrong PIN in 15 minutes closes the screen, also for the right one.
select tests.authenticate_as_anonymous('tablet_2');
select public.unlock_redeem('9999'), public.unlock_redeem('9998'), public.unlock_redeem('9997'),
  public.unlock_redeem('9996');
select is(public.unlock_redeem('4827') ->> 'ok', 'true', 'four wrong PINs leave one more try');
insert into answers values ('fifth', public.unlock_redeem('9995'));
select is((select answer ->> 'error' from answers where name = 'fifth'), 'rate_limited', 'the fifth wrong one closes the screen, a right one in between or not');
select ok(
  (select (answer ->> 'retry_at')::timestamptz between now() + interval '14 minutes' and now() + interval '16 minutes'
   from answers where name = 'fifth'),
  'for 15 minutes'
);
select is(public.unlock_redeem('4827') ->> 'error', 'rate_limited', 'a right PIN does not open it');
select ok((public.get_redeem_screen() ->> 'locked_until') is not null, 'the screen says until when');
select is(public.unlock_redeem('9994') ->> 'error', 'rate_limited', 'and no more PINs are tried');
select is(tests.attempts('screen_2', 'invalid_pin'), 5, 'so only five were');
select is(tests.attempts('screen_2', 'rate_limited'), 1, 'tries while closed are kept once a minute');

-- Tries older than the window no longer count.
select tests.as_postgres();
insert into public.redemption_attempts (restaurant_id, code_tried, result, device_id, created_at)
select tests.uid('rest_a'), '', 'invalid_pin', tests.uid('screen_old'), now() - interval '16 minutes'
from generate_series(1, 5);
select tests.authenticate_as_anonymous('tablet_old');
select is(public.unlock_redeem('4827') ->> 'ok', 'true', 'after 15 minutes the screen opens again');

-- Another restaurant's people do not unlock this one.
select tests.authenticate_as_anonymous('tablet_b');
select is(public.unlock_redeem('190254') ->> 'error', 'invalid_pin', 'a PIN works only at its own restaurant');
select is(public.unlock_redeem('4827') #>> '{staff,name}', 'Bo', 'where the same PIN is someone else''s');

-- ---------------------------------------------------------------------------------------------
-- Checking a code
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select tests.reward('r_spend', 'SPEND2', '{"minSpendCents":2500,"dineInOnly":true}');
select tests.reward('r_expired', 'XPRD22', '{}', now() - interval '1 day');
select tests.reward('r_void', 'VXXD22');
update public.rewards set status = 'void' where id = tests.uid('r_void');
select tests.reward('r_day', 'DAYS22', jsonb_build_object('validDays', jsonb_build_array(
  (extract(dow from now() at time zone 'America/Toronto')::int + 3) % 7)));
select tests.reward('r_today', 'TDAY22', jsonb_build_object('validDays', jsonb_build_array(
  extract(dow from now() at time zone 'America/Toronto')::int)));
select tests.reward('r_time', 'TMES22', jsonb_build_object('validTime', jsonb_build_object(
  'start', to_char((now() at time zone 'America/Toronto') + interval '2 hours', 'HH24:MI'),
  'end', to_char((now() at time zone 'America/Toronto') + interval '3 hours', 'HH24:MI'))));
select tests.reward('r_now', 'NWWW22', jsonb_build_object('validTime', jsonb_build_object(
  'start', to_char((now() at time zone 'America/Toronto') - interval '1 hour', 'HH24:MI'),
  'end', to_char((now() at time zone 'America/Toronto') + interval '1 hour', 'HH24:MI'))));

select tests.authenticate_as_anonymous('tablet_1');
insert into answers values ('valid', public.check_reward('abc-234'));
select is((select answer ->> 'ok' from answers where name = 'valid'), 'true', 'a valid code is found, however it is typed');
select is((select answer #>> '{reward,code}' from answers where name = 'valid'), 'ABC234', 'as it is stored');
select is((select answer #>> '{reward,guest,first_name}' from answers where name = 'valid'), 'Gita', 'with the guest''s first name');
select is((select answer #>> '{reward,guest,visit_number}' from answers where name = 'valid'), '2', 'which visit this is');
select is(
  (select answer #> '{reward,rules}' from answers where name = 'valid'),
  '{"minSpendCents":null,"dineInOnly":false,"validDays":null,"validTime":null}'::jsonb,
  'and every rule, also from an older snapshot without them'
);
select ok(
  (select answer::text !~ '4165550101|@' from answers where name = 'valid'), 'never their phone number or email'
);
select tests.as_postgres();
select is((select status::text from public.rewards where code = 'ABC234'), 'active', 'checking does not use the reward');
select is(tests.attempts('screen_1', 'redeemed'), 0, 'nor count as a redemption');

select tests.authenticate_as_anonymous('tablet_1');
select is(public.check_reward('GHJ789') ->> 'error', 'not_found', 'another restaurant''s code is unknown here');
select is(public.check_reward('GHJ789') -> 'reward', null, 'and nothing about it is told');
select is(public.check_reward('QQQQQQ') ->> 'error', 'not_found', 'so is a code nobody has');
select is(public.check_reward(null) ->> 'error', 'not_found', 'and no code at all');
select is(public.check_reward('XPRD22') ->> 'error', 'expired', 'an expired reward is refused');
select is(public.check_reward('XPRD22') #>> '{reward,title}', 'Welcome gift', 'with what it was');
select is(public.check_reward('VXXD22') ->> 'error', 'void', 'so is a cancelled one');
select is(public.check_reward('DAYS22') ->> 'error', 'not_valid_now', 'one for another day');
select is(public.check_reward('TMES22') ->> 'error', 'not_valid_now', 'and one for later today');
select is(public.check_reward('TDAY22') ->> 'ok', 'true', 'one for today is fine');
select is(public.check_reward('NWWW22') ->> 'ok', 'true', 'and one for this hour');
select is(public.check_reward('SPEND2') #>> '{reward,rules,minSpendCents}', '2500', 'a minimum spend is shown for staff to check');
select is(tests.attempts('screen_1', 'not_found'), 4, 'every unknown code is kept');
select is(
  tests.attempts('screen_1', 'expired') + tests.attempts('screen_1', 'void') + tests.attempts('screen_1', 'not_valid_now'),
  5, 'and every refused one'
);

-- ---------------------------------------------------------------------------------------------
-- Redeeming
-- ---------------------------------------------------------------------------------------------

insert into answers values ('redeemed', public.redeem_reward('ABC234'));
select is((select answer ->> 'ok' from answers where name = 'redeemed'), 'true', 'a valid code is redeemed');
select is((select answer #>> '{reward,redeemed_by}' from answers where name = 'redeemed'), 'Ana', 'by the person the screen is unlocked for');
select is((select answer #>> '{reward,guest,visit_number}' from answers where name = 'redeemed'), '2', 'and it is the visit the check said');

insert into answers values ('again', public.redeem_reward('ABC234'));
select is((select answer ->> 'error' from answers where name = 'again'), 'already_redeemed', 'a code works once');
select ok((select answer #>> '{reward,redeemed_at}' is not null and answer #>> '{reward,redeemed_by}' = 'Ana' from answers where name = 'again'), 'with when, and by whom');
select is(public.check_reward('ABC234') ->> 'error', 'already_redeemed', 'checking it says the same');

select tests.as_postgres();
select ok(
  (select status = 'redeemed' and redeemed_at is not null
     and redeemed_device_id = tests.uid('screen_1')
     and redeemed_by_staff_id = (select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')
   from public.rewards where code = 'ABC234'),
  'the reward keeps when, who and on which screen'
);
select is(
  (select count(*)::int from public.redemption_attempts a
   where a.reward_id = tests.uid('reward_guest_g_rest_a') and a.result = 'redeemed' and a.staff_id is not null),
  1, 'and one redemption is kept, with its staff member'
);
select is(
  (select visit_count from public.guest_restaurants where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a')),
  2, 'the visit is counted'
);
select is(
  (select points_balance from public.guest_restaurants where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a')),
  10, 'but redeeming earns no points: those are for spending'
);

-- The same evening: no second visit.
select tests.authenticate_as_anonymous('tablet_1');
insert into answers values ('second', public.redeem_reward('TDAY22'));
select is((select answer ->> 'ok' from answers where name = 'second'), 'true', 'a second reward the same day is redeemed');
select is((select answer #>> '{reward,guest,visit_number}' from answers where name = 'second'), '2', 'without a second visit');

-- Refusals redeem nothing.
select is(public.redeem_reward('XPRD22') ->> 'error', 'expired', 'an expired reward is not redeemed');
select is(public.redeem_reward('DAYS22') ->> 'error', 'not_valid_now', 'nor one for another day');
select is(public.redeem_reward('GHJ789') ->> 'error', 'not_found', 'nor another restaurant''s');
insert into answers values ('spend', public.redeem_reward('SPEND2'));
select is((select answer ->> 'error' from answers where name = 'spend'), 'confirm_min_spend', 'a minimum spend must be checked on the bill first');
select is(public.redeem_reward('SPEND2', null) ->> 'error', 'confirm_min_spend', 'saying nothing is not enough');
select is(public.redeem_reward('SPEND2', true) ->> 'ok', 'true', 'then it is redeemed');
select tests.as_postgres();
select is(
  (select array_agg(code order by code) from public.rewards where restaurant_id = tests.uid('rest_a') and status = 'redeemed'),
  array['ABC234', 'SPEND2', 'TDAY22'], 'only those three are used'
);
select is((select status::text from public.rewards where code = 'GHJ789'), 'active', 'the other restaurant''s is untouched');

-- A code can come back once it is used: the active reward is the one that counts.
select tests.reward('r_reused', 'ABC234', '{}', now() + interval '3 days', 'guest_h');
select tests.authenticate_as_anonymous('tablet_1');
select is(public.check_reward('ABC234') #>> '{reward,guest,first_name}', 'Hari', 'a reused code means the reward that is active now');

-- Today's list: rewards only, newest first, five at most.
insert into answers values ('today', public.get_redeem_screen());
select is((select jsonb_array_length(answer -> 'today') from answers where name = 'today'), 5, 'the screen lists the last five of today');
select ok(
  (select bool_and(e ->> 'reward' is not null and e ->> 'guest_first_name' is not null)
   from answers, jsonb_array_elements(answer -> 'today') e where name = 'today'),
  'each with its reward and guest, without wrong PINs and unknown codes'
);

-- ---------------------------------------------------------------------------------------------
-- The screen locks
-- ---------------------------------------------------------------------------------------------

select is(public.lock_redeem(), true, 'staff lock the screen');
select is(public.check_reward('ABC234') ->> 'error', 'locked', 'and it needs a PIN again');
select is(public.unlock_redeem('190254') #>> '{staff,name}', 'Luca', 'the next person unlocks it');

select tests.as_postgres();
update private.staff_unlocks set expires_at = now() + interval '10 seconds' where device_id = tests.uid('screen_1');
select tests.authenticate_as_anonymous('tablet_1');
select public.check_reward('NWWW22');
select tests.as_postgres();
select is(
  (select expires_at from private.staff_unlocks where device_id = tests.uid('screen_1')),
  now() + interval '5 minutes', 'each use keeps it open for five more minutes'
);
update private.staff_unlocks set expires_at = now() where device_id = tests.uid('screen_1');
select tests.authenticate_as_anonymous('tablet_1');
select is(public.redeem_reward('NWWW22') ->> 'error', 'locked', 'left alone, it locks itself');

-- Ten unknown codes in ten minutes close it for codes. Screen 1 tried five above.
select public.unlock_redeem('190254');
select count(public.check_reward('ZZZZ2' || n)) from generate_series(2, 6) n;
select is(tests.attempts('screen_1', 'not_found'), 10, 'after ten unknown codes');
insert into answers values ('codes', public.check_reward('NWWW22'));
select is((select answer ->> 'error' from answers where name = 'codes'), 'rate_limited', 'a screen waits, also for a good code');
select ok((select (answer ->> 'retry_at')::timestamptz > now() from answers where name = 'codes'), 'and says until when');
select is(public.redeem_reward('NWWW22') ->> 'error', 'rate_limited', 'redeeming waits too');

-- ---------------------------------------------------------------------------------------------
-- New PINs, and people who leave
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('tablet_old');
select is(public.get_redeem_screen() #>> '{staff,name}', 'Ana', 'Ana has another screen open');

select tests.authenticate_as('owner_a');
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '190254') ->> 'error',
  'pin_taken', 'a new PIN cannot be a colleague''s'
);
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '1111') ->> 'error',
  'easy_pin', 'nor an easy one'
);
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '7302') ->> 'ok',
  'true', 'an owner gives someone a new PIN'
);
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '7302') ->> 'ok',
  'true', 'setting the same one again is fine'
);
select tests.authenticate_as_anonymous('tablet_old');
select is(public.get_redeem_screen() -> 'staff', 'null'::jsonb, 'a screen opened with the old PIN locks');
select is(public.unlock_redeem('4827') ->> 'error', 'invalid_pin', 'the old PIN stops working');
select is(public.unlock_redeem('7302') #>> '{staff,name}', 'Ana', 'the new one works');

select tests.authenticate_as('owner_b');
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '5091') ->> 'error',
  'not_found', 'another restaurant''s owner finds nobody'
);
select is(
  public.remove_staff((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')) ->> 'error',
  'not_found', 'and removes nobody'
);
select tests.authenticate_as_anonymous('owner_a');
select is(
  public.remove_staff((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')) ->> 'error',
  'not_found', 'nor does an anonymous token'
);

select tests.authenticate_as('manager_a');
insert into answers values ('gone', public.remove_staff((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana')));
select ok(
  (select answer #>> '{staff,active}' = 'false' and answer #>> '{staff,has_pin}' = 'false' from answers where name = 'gone'),
  'a manager removes someone, and their PIN with them'
);
select tests.authenticate_as_anonymous('tablet_old');
select is(public.check_reward('NWWW22') ->> 'error', 'locked', 'their open screen locks at once');
select is(public.unlock_redeem('7302') ->> 'error', 'invalid_pin', 'and their PIN opens nothing');

select tests.authenticate_as('owner_a');
select is(public.add_staff(tests.uid('rest_a'), 'Priya', '7302') ->> 'ok', 'true', 'their PIN is free for someone else');
select is(
  public.set_staff_pin((select (answer #>> '{staff,id}')::uuid from answers where name = 'ana'), '6148') #>> '{staff,active}',
  'true', 'a new PIN brings them back'
);
-- Server code that switches someone off in the table takes their PIN with it.
select tests.as_postgres();
update public.staff set active = false where id = (select (answer #>> '{staff,id}')::uuid from answers where name = 'luca');
select is(
  (select pin_hash from public.staff where id = (select (answer #>> '{staff,id}')::uuid from answers where name = 'luca')),
  null, 'switching someone off in the table takes their PIN too'
);
select is(
  (select array_agg(distinct action order by action) from public.audit_log where target_table = 'staff'),
  array['staff.added', 'staff.pin_set', 'staff.removed'], 'the audit log records each change'
);

-- ---------------------------------------------------------------------------------------------
-- The owner's staff page
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
insert into answers values ('page', public.get_staff(tests.uid('rest_a')));
select is(
  (select jsonb_path_query_array(answer, '$.staff[*].name') from answers where name = 'page'),
  '["Ana", "Priya", "Server A", "Luca"]'::jsonb, 'the page lists people, those who left last'
);
select is(
  (select answer #>> '{staff,0,redeemed_30_days}' from answers where name = 'page'), '3', 'with what each redeemed'
);
select ok(
  (select exists (select 1 from jsonb_array_elements(answer -> 'activity') e where e ->> 'result' = 'invalid_pin' and e ->> 'screen' = 'Bar')
   from answers where name = 'page'),
  'and the last tries, wrong PINs too, with their screen'
);
select ok((select answer::text !~ '\$2[abxy]\$' from answers where name = 'page'), 'never a hash');
select tests.as_postgres();
select is(
  (select answer ->> 'timezone' from answers where name = 'page'),
  (select timezone from public.restaurants where id = tests.uid('rest_a')),
  'and the time zone its times are read in'
);
select tests.authenticate_as('owner_a');
select throws_ok($$ select public.get_staff(tests.uid('rest_b')) $$, '42501', null, 'not another restaurant''s');
select tests.authenticate_as_anonymous('tablet_1');
select throws_ok($$ select public.get_staff(tests.uid('rest_a')) $$, '42501', null, 'an Orders screen does not see it');

-- ---------------------------------------------------------------------------------------------
-- Visits and points
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select array_agg(private.is_new_visit(t, 'America/Toronto') order by n)
   from (values
     (1, null::timestamptz), (2, now()), (3, now() - interval '3 hours'), (4, now() - interval '25 hours')
   ) v (n, t)),
  array[true, false, false, true], 'a visit is another day, at least four hours later'
);
select is(
  (select array_agg(private.points_for_spend(s::jsonb, 4275) order by n)
   from (values (1, '{}'), (2, '{"centsPerPoint":100}'), (3, '{"centsPerPoint":0}'),
     (4, '{"centsPerPoint":100001}'), (5, '{"centsPerPoint":"9"}'), (6, '{"centsPerPoint":2.5}'),
     (7, '{"centsPerPoint":5000}')) v (n, s)),
  array[427, 42, 0, 427, 427, 427, 0], 'ten points for each dollar, or what the restaurant sets'
);
select is(
  (select array_agg(private.points_for_spend('{"centsPerPoint":1}', cents) order by n)
   from (values (1, null), (2, -500), (3, 0), (4, 99), (5, 100000000)) v (n, cents)),
  array[0, 0, 0, 99, 100000], 'nothing spent earns nothing, and one order has a most'
);

-- H has ordered at B; serving the order is a visit there, and earns B's points for its total.
update public.restaurants set settings = '{"centsPerPoint":50}' where id = tests.uid('rest_b');
create temp table order_h as
  select subtotal_cents / 50 as points from public.orders where id = tests.uid('order_h_b');
select ok((select points > 1 from order_h), 'the order is worth some points');
update public.orders set status = 'accepted' where id = tests.uid('order_h_b');
update public.orders set status = 'ready' where id = tests.uid('order_h_b');
select is(
  (select visit_count || ':' || points_balance from public.guest_restaurants where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_b')),
  '1:10', 'an order is no visit and earns nothing before it is served'
);
update public.orders set status = 'served' where id = tests.uid('order_h_b');
select is(
  (select visit_count || ':' || points_balance from public.guest_restaurants where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_b')),
  (select '2:' || 10 + points from order_h), 'a served order counts a visit and earns its points'
);
select is(
  (select delta || ':' || reason from public.points_ledger where order_id = tests.uid('order_h_b')),
  (select points || ':order' from order_h), 'the ledger names the order'
);
select throws_ok(
  $$insert into public.points_ledger (guest_id, restaurant_id, delta, reason, order_id)
    values (tests.uid('guest_h'), tests.uid('rest_b'), 1, 'order', tests.uid('order_h_b'))$$,
  '23505', null, 'an order earns once'
);
select tests.authenticate_as_anonymous('tablet_b');
select is(public.redeem_reward('GHJ789') ->> 'ok', 'true', 'a reward is redeemed at the same meal');
select tests.as_postgres();
select is(
  (select visit_count || ':' || points_balance from public.guest_restaurants where guest_id = tests.uid('guest_h') and restaurant_id = tests.uid('rest_b')),
  (select '2:' || 10 + points from order_h), 'which adds no visit and no points'
);

-- ---------------------------------------------------------------------------------------------
-- The diner's phone hears it
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select payload #>> '{record,status}' from realtime.messages where topic = 'reward:' || tests.uid('reward_guest_h_rest_b')),
  'redeemed', 'redeeming a reward is sent on its own channel'
);
select tests.authenticate_as('guest_h');
select ok(private.can_join_topic('reward:' || tests.uid('reward_guest_h_rest_b')), 'its guest may listen there');
select ok(not private.can_join_topic('reward:' || tests.uid('reward_guest_g_rest_a')), 'but not to another guest''s');
select ok(not private.can_join_topic('reward:not-a-uuid'), 'a topic that is no reward id is refused');
select tests.authenticate_as('owner_a');
select ok(not private.can_join_topic('reward:' || tests.uid('reward_guest_g_rest_a')), 'nor may the restaurant');

select * from finish();
rollback;
