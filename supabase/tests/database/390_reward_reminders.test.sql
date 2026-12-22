-- W8b: reminders about rewards. Who is told, when, and never twice or too often. Every moment is in
-- Toronto, where restaurant A is; restaurant B is in Vancouver, two or three hours behind.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(43);

-- A moment some days from today, by the clock in Toronto.
create function tests.at(p_day int, p_time time)
returns timestamptz
language sql
stable
as $$ select ((now() at time zone 'America/Toronto')::date + p_day + p_time) at time zone 'America/Toronto' $$;

-- What goes out at that moment, as "kind reward" in the order it is sent. The names are the test's.
create function tests.remind(p_day int, p_time time, p_limit int default 50)
returns text[]
language sql
volatile
as $$
  select coalesce(array_agg(
    (r.value ->> 'kind') || ' ' || (
      select n from unnest(array[
        'reward_guest_g_rest_a', 'reward_guest_h_rest_a', 'reward_guest_h_rest_b', 'gift', 'late'
      ]) n where tests.uid(n)::text = r.value ->> 'reward_id'
    ) order by r.ordinality
  ), '{}')
  from jsonb_array_elements(private.reward_reminders(tests.at(p_day, p_time), p_limit))
    with ordinality r
$$;

create function tests.agree(p_guest text, p_granted boolean)
returns void
language sql
as $$
  insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
    wording_text_hash, source)
  values (tests.uid(p_guest), null, 'push', p_granted, 'push-2026-12',
    encode(extensions.digest('wording', 'sha256'), 'hex'), 'app_settings')
$$;

create function tests.message(p_key text)
returns public.messages
language sql
stable
security definer
as $$
  select m from public.messages m
  where m.dedupe_key = split_part(p_key, ':', 1) || ':' || tests.uid(split_part(p_key, ':', 2))
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may call them
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  'select public.begin_reward_reminders()', '42501', null, 'a guest cannot ask whom to remind'
);
select throws_ok(
  $$ select public.finish_reward_reminders('{}') $$, '42501', null, 'nor say what was sent'
);
select tests.authenticate_as('owner_a');
select throws_ok(
  'select public.begin_reward_reminders()', '42501', null,
  'the people of the restaurant cannot read their guests'' push tokens'
);
select tests.as_anon();
select throws_ok(
  'select public.begin_reward_reminders()', '42501', null, 'nor can anyone without an account'
);
select tests.as_service();
select throws_ok(
  'select private.reward_reminders(now(), 1)', '42501', null, 'the server does not choose the moment'
);
select is(
  public.begin_reward_reminders(), '[]', 'the server gets an empty list when nobody is to be told'
);

-- ---------------------------------------------------------------------------------------------
-- A reward that is about to end
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.rewards set issued_at = tests.at(-4, '12:00'), expires_at = tests.at(10, '20:00')
where id = tests.uid('reward_guest_g_rest_a');
update public.rewards set issued_at = tests.at(-4, '12:00'), expires_at = tests.at(10, '21:00')
where id = tests.uid('reward_guest_h_rest_a');
update public.rewards set issued_at = tests.at(-6, '12:00'), expires_at = tests.at(9, '20:00')
where id = tests.uid('reward_guest_h_rest_b');

select is(tests.remind(3, '12:00'), '{}', 'a guest who never agreed to notifications gets none');
select tests.agree('guest_g', true);
select tests.agree('guest_h', true);
select tests.agree('guest_h', false);

select is(tests.remind(2, '12:00'), '{}', 'eight days before the end is too early');
select is(tests.remind(3, '08:59'), '{}', 'nobody is told before 9 in the morning');
select is(tests.remind(3, '21:00'), '{}', 'nor from 9 in the evening');

create temp table told as
select value as reminder from jsonb_array_elements(private.reward_reminders(tests.at(3, '12:00'), 50));
select is(
  (select count(*)::int from told), 1,
  'a week before the end the guest is told, and not the one who took their yes back'
);
select is(
  (select reminder - 'id' - 'phones' - 'expires_at' from told),
  jsonb_build_object(
    'kind', 'expiring',
    'reward_id', tests.uid('reward_guest_g_rest_a'),
    'title', 'Welcome gift',
    'reward_description', 'A free dessert',
    'points_spent', null,
    'restaurant_name', 'Test Kitchen A',
    'timezone', 'America/Toronto',
    'days_left', 7
  ),
  'with what the notification says'
);
select is(
  (select (reminder ->> 'expires_at')::timestamptz from told), tests.at(10, '20:00'),
  'and when the reward ends'
);
select is(
  (select reminder -> 'phones' from told),
  (select jsonb_build_array(jsonb_build_object('id', t.id, 'token', t.expo_push_token))
   from public.push_tokens t where t.user_id = tests.uid('guest_g')),
  'to the guest''s own phone'
);
select is(
  (select row(m.id, m.guest_id, m.restaurant_id, m.status, m.channel_planned, m.channel_used, m.payload)::text
   from tests.message('reward_expiring:reward_guest_g_rest_a') m),
  (select row((reminder ->> 'id')::uuid, tests.uid('guest_g'), tests.uid('rest_a'),
    'sending'::public.message_status, 'push_only'::public.message_route, 'push'::public.message_channel,
    jsonb_build_object('reward_id', tests.uid('reward_guest_g_rest_a')))::text from told),
  'and it is written down as being sent'
);
select is(tests.remind(3, '12:05'), '{}', 'asking again gets nothing');
select is(tests.remind(8, '12:00'), '{}', 'nor does another day: a reward is reminded of once');

-- ---------------------------------------------------------------------------------------------
-- One a day, and the clock of each restaurant
-- ---------------------------------------------------------------------------------------------

select tests.agree('guest_h', true);
select is(
  tests.remind(3, '10:30'), array['expiring reward_guest_h_rest_a'],
  'while Vancouver still sleeps, only Toronto''s goes out'
);
select is(
  tests.remind(3, '13:00'), '{}', 'once Vancouver is awake, the guest already had one today'
);
select is(
  tests.remind(4, '12:00'), array['expiring reward_guest_h_rest_b'], 'the other one goes the next day'
);

-- ---------------------------------------------------------------------------------------------
-- What Expo said
-- ---------------------------------------------------------------------------------------------

select tests.as_service();
select lives_ok(
  $$ select public.finish_reward_reminders(
    array[(tests.message('reward_expiring:reward_guest_g_rest_a')).id],
    array[(tests.message('reward_expiring:reward_guest_h_rest_b')).id, gen_random_uuid()]
  ) $$,
  'the server says which were taken'
);
select tests.as_postgres();
select is(
  (tests.message('reward_expiring:reward_guest_g_rest_a')).status, 'sent', 'one was sent'
);
select isnt(
  (tests.message('reward_expiring:reward_guest_g_rest_a')).sent_at, null, 'with its time'
);
select is(
  (tests.message('reward_expiring:reward_guest_h_rest_b')).status, 'failed', 'one was not'
);
select is(
  (tests.message('reward_expiring:reward_guest_h_rest_a')).status, 'sending',
  'and one nobody spoke of stays as it was'
);
select is(
  tests.remind(4, '20:00'), '{}', 'one that was not sent is not tried again the same day'
);
select is(
  tests.remind(5, '12:00'), array['expiring reward_guest_h_rest_b'], 'but it is the next day'
);
select is(
  (select count(*)::int from public.messages
   where dedupe_key = 'reward_expiring:' || tests.uid('reward_guest_h_rest_b')),
  1, 'as the same message'
);
select public.finish_reward_reminders(
  '{}', array(select id from public.messages where guest_id = tests.uid('guest_g'))
);
select is(
  (select array_agg(status::text order by dedupe_key) from public.messages
   where guest_id = tests.uid('guest_g')),
  array['sent', 'scheduled'], 'a finished one never changes, nor does another kind of message'
);

-- ---------------------------------------------------------------------------------------------
-- A gift for the next visit, once it can be used
-- ---------------------------------------------------------------------------------------------

insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, issued_at, starts_at,
  expires_at, rules_snapshot)
values (tests.uid('gift'), tests.uid('offer_b'), tests.uid('guest_g'), tests.uid('rest_b'), 'KMN234',
  tests.at(11, '19:00'), tests.at(12, '03:00'), tests.at(26, '03:00'), '{"expiryDays":14}');

select is(tests.remind(11, '20:00'), '{}', 'a gift that cannot be used yet is not announced');
select is(tests.remind(14, '13:00'), '{}', 'two days after it could be used it is no longer news');
select is(tests.remind(12, '13:00'), array['ready gift'], 'on its first day it is');
update public.rewards set expires_at = tests.at(14, '20:00') where id = tests.uid('gift');
select is(
  tests.remind(13, '13:00'), '{}',
  'a restaurant''s next reminder waits three days, also when the reward ends sooner'
);

-- ---------------------------------------------------------------------------------------------
-- What the restaurant and Abar can switch off, and rewards that are no longer there
-- ---------------------------------------------------------------------------------------------

insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, issued_at, expires_at,
  rules_snapshot)
values (tests.uid('late'), tests.uid('offer_a'), tests.uid('guest_g'), tests.uid('rest_a'), 'PQR234',
  tests.at(20, '12:00'), tests.at(34, '20:00'), '{"expiryDays":14}');
insert into public.automations (id, restaurant_id, kind, enabled, config)
values (tests.uid('reminders_a'), tests.uid('rest_a'), 'expiry_reminder', false, '{}');

select is(tests.remind(30, '12:00'), '{}', 'a restaurant that switched reminders off sends none');
update public.automations set enabled = true, config = '{"daysBefore":3}'
where id = tests.uid('reminders_a');
select is(tests.remind(30, '12:00'), '{}', 'one that chose three days does not send four days before');

insert into private.feature_switches (feature, enabled) values ('automations', false);
select is(tests.remind(31, '12:00'), '{}', 'Abar can switch them off for every restaurant');
delete from private.feature_switches where feature = 'automations';

update public.restaurants set status = 'paused' where id = tests.uid('rest_a');
select is(tests.remind(31, '12:00'), '{}', 'a restaurant that is closed for a while sends none');
update public.restaurants set status = 'live' where id = tests.uid('rest_a');

update public.rewards set status = 'redeemed', redeemed_at = now() where id = tests.uid('late');
select is(tests.remind(31, '12:00'), '{}', 'a reward that was used is not about to end');
update public.rewards set status = 'active', redeemed_at = null where id = tests.uid('late');

update public.push_tokens set disabled_at = now() where user_id = tests.uid('guest_g');
select is(tests.remind(31, '12:00'), '{}', 'a guest who no longer has the app cannot be told');
update public.push_tokens set disabled_at = null where user_id = tests.uid('guest_g');

select is(tests.remind(35, '12:00'), '{}', 'nor of a reward that has ended');
select is(tests.remind(31, '12:00', 0), '{}', 'nothing is begun beyond what the server asks for');
select is(
  tests.remind(31, '12:00'), array['expiring late'], 'and with all of that in order, it goes out'
);
select is(
  (tests.message('reward_expiring:late')).automation_id, tests.uid('reminders_a'),
  'under the restaurant''s own reminders'
);

select * from finish();
rollback;
