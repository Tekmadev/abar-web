-- W8c: the birthday gift. Who gets it, when, and only once a year; what the owner sets; and the
-- switch for reminders. Restaurant A is in Toronto, B in Vancouver.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(57);

-- A moment some days from today, by the clock in Toronto.
create function tests.at(p_day int, p_time time)
returns timestamptz
language sql
stable
as $$ select ((now() at time zone 'America/Toronto')::date + p_day + p_time) at time zone 'America/Toronto' $$;

-- A guest whose birthday is that many days from today in Toronto.
create function tests.born(p_guest text, p_day int)
returns void
language sql
as $$
  update public.guests
  set birthday_month = extract(month from (tests.at(p_day, '12:00') at time zone 'America/Toronto')),
    birthday_day = extract(day from (tests.at(p_day, '12:00') at time zone 'America/Toronto'))
  where id = tests.uid(p_guest)
$$;

create function tests.gifts(p_guest text, p_rest text)
returns setof public.rewards
language sql
stable
security definer
as $$
  select w.* from public.rewards w join public.offers o on o.id = w.offer_id
  where o.kind = 'birthday' and w.guest_id = tests.uid(p_guest) and w.restaurant_id = tests.uid(p_rest)
$$;

create function tests.gift(p_description text, p_days int default 14, p_min int default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('title', 'Birthday gift', 'description', p_description,
    'min_spend_cents', p_min, 'dine_in_only', true, 'expiry_days', p_days)
$$;

-- ---------------------------------------------------------------------------------------------
-- Which day a birthday is
-- ---------------------------------------------------------------------------------------------

select is(private.next_birthday(7, 4, '2027-07-04'), '2027-07-04', 'today is the next one');
select is(private.next_birthday(7, 4, '2027-07-05'), '2028-07-04', 'the day after, it is next year');
select is(private.next_birthday(1, 2, '2027-12-29'), '2028-01-02', 'it may be over New Year');
select is(private.next_birthday(12, 31, '2027-12-29'), '2027-12-31', 'or be the last day');
select is(
  private.next_birthday(2, 29, '2027-02-20'), '2027-02-28',
  'February 29 is the 28th in the years between'
);
select is(private.next_birthday(2, 29, '2028-02-20'), '2028-02-29', 'and itself in a leap year');

-- ---------------------------------------------------------------------------------------------
-- Who may call them
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  'select public.give_birthday_gifts()', '42501', null, 'a guest cannot hand out gifts'
);
select throws_ok(
  $$ select public.get_automations(tests.uid('rest_a')) $$, '42501', null,
  'nor read what a restaurant does by itself'
);
select throws_ok(
  $$ select public.save_birthday_gift(tests.uid('rest_a'), tests.gift('A cake')) $$, '42501', null,
  'nor set its gift'
);
select throws_ok(
  $$ select public.set_reminders(tests.uid('rest_a'), false) $$, '42501', null,
  'nor switch its reminders'
);
select tests.authenticate_as('owner_b');
select throws_ok(
  'select public.give_birthday_gifts()', '42501', null, 'an owner cannot hand them out either'
);
select throws_ok(
  $$ select public.get_automations(tests.uid('rest_a')) $$, '42501', null,
  'nor read another restaurant''s'
);
select throws_ok(
  $$ select public.save_birthday_gift(tests.uid('rest_a'), null) $$, '42501', null,
  'nor stop its gift'
);
select throws_ok(
  $$ select public.set_reminders(tests.uid('rest_a'), false) $$, '42501', null,
  'nor switch its reminders'
);
select tests.as_anon();
select throws_ok(
  $$ select public.get_automations(tests.uid('rest_a')) $$, '42501', null,
  'without an account there is nothing to read'
);
select tests.as_service();
select throws_ok(
  'select private.give_birthday_gifts(now(), 1)', '42501', null,
  'the server does not choose the moment'
);
select is(public.give_birthday_gifts(), 0, 'without an offer, nobody gets a gift');

-- ---------------------------------------------------------------------------------------------
-- What the owner sets
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.get_automations(tests.uid('rest_a')), '{"birthday_gift": null, "winback_gift": null, "reminders": true}',
  'at first there is no birthday gift, and reminders are on'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), tests.gift('  A free   tiramisu ', 10, 2000))
    #- '{birthday_gift,id}',
  '{"birthday_gift": {"title": "Birthday gift", "description": "A free tiramisu",
    "min_spend_cents": 2000, "dine_in_only": true, "expiry_days": 10}, "winback_gift": null,
    "reminders": true}',
  'the owner sets one, and reads it back tidied'
);
select throws_ok(
  $$ select public.save_birthday_gift(tests.uid('rest_a'), tests.gift('')) $$, '22023', null,
  'a gift is something'
);
select throws_ok(
  $$ select public.save_birthday_gift(tests.uid('rest_a'), tests.gift('A cake', 0)) $$, '22023', null,
  'that lasts a day at least'
);
select throws_ok(
  $$ select public.save_birthday_gift(tests.uid('rest_a'), tests.gift('A cake', 14, 500001)) $$,
  '22023', null, 'on a bill of up to $5,000'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), null) -> 'birthday_gift', 'null', 'it can be stopped'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), 'null') -> 'birthday_gift', 'null',
  'and stopping it again changes nothing'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), tests.gift('A free tiramisu', 10))
    #>> '{birthday_gift,description}',
  'A free tiramisu', 'and started again'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.offers
   where restaurant_id = tests.uid('rest_a') and kind = 'birthday'),
  1, 'as the same offer'
);
select is(
  (select reward_description from public.offers
   where restaurant_id = tests.uid('rest_a') and kind = 'welcome' and active),
  'A free dessert', 'the welcome gift is another one'
);

-- ---------------------------------------------------------------------------------------------
-- Who gets it
-- ---------------------------------------------------------------------------------------------

select is(
  private.give_birthday_gifts(tests.at(0, '12:00'), 50), 0,
  'guests who never said their birthday get none'
);
select tests.born('guest_g', 20);
select tests.born('guest_h', 200);
select is(
  private.give_birthday_gifts(tests.at(12, '23:59'), 50), 0, 'eight days before is too early'
);
select is(
  private.give_birthday_gifts(tests.at(13, '00:01'), 0), 0,
  'nothing is given beyond what the server asks for'
);

update public.guest_restaurants set visit_count = 0
where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a');
select is(
  private.give_birthday_gifts(tests.at(13, '12:00'), 50), 0,
  'someone who has never been there gets none'
);
update public.guest_restaurants set visit_count = 1
where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a');
update public.restaurants set status = 'paused' where id = tests.uid('rest_a');
select is(
  private.give_birthday_gifts(tests.at(13, '12:00'), 50), 0,
  'a restaurant that is closed for a while gives none'
);
update public.restaurants set status = 'live' where id = tests.uid('rest_a');
insert into private.feature_switches (feature, enabled) values ('automations', false);
select is(
  private.give_birthday_gifts(tests.at(13, '12:00'), 50), 0,
  'Abar can switch them off for every restaurant'
);
delete from private.feature_switches where feature = 'automations';

select is(
  private.give_birthday_gifts(tests.at(13, '12:00'), 50), 1, 'a week before, the guest gets it'
);
select is(
  (select row(title, description, status::text, starts_at, points_spent, issued_at)::text
   from tests.gifts('guest_g', 'rest_a')),
  row('Birthday gift', 'A free tiramisu', 'active', null::timestamptz, null::int, tests.at(13, '12:00'))::text,
  'to use at once'
);
select is(
  (select expires_at from tests.gifts('guest_g', 'rest_a')),
  tests.at(31, '00:00') - interval '1 second',
  'until ten days after the birthday, the last one whole'
);
select is(
  (select rules_snapshot from tests.gifts('guest_g', 'rest_a')),
  '{"kind": "birthday", "minSpendCents": null, "dineInOnly": true, "validDays": null,
    "validTime": null, "expiryDays": 10}',
  'under the rules of that day'
);
select is(
  private.give_birthday_gifts(tests.at(13, '12:05'), 50) + private.give_birthday_gifts(tests.at(20, '12:00'), 50),
  0, 'once'
);
select tests.born('guest_g', 60);
select is(
  private.give_birthday_gifts(tests.at(58, '12:00'), 50), 0, 'another birthday brings no second gift'
);
select tests.born('guest_g', 20);
select is(
  private.give_birthday_gifts(tests.at(380, '12:00'), 50), 1, 'the next year does'
);

-- The restaurant's own day: at 1 in the morning in Toronto it is still yesterday in Vancouver.
select tests.authenticate_as('owner_b');
select public.save_birthday_gift(tests.uid('rest_b'), tests.gift('A free coffee'));
select tests.as_postgres();
select tests.born('guest_h', 40);
select is(
  private.give_birthday_gifts(tests.at(33, '01:00'), 50), 1, 'Toronto''s gift goes out on its own day'
);
select is(
  (select count(*)::int from tests.gifts('guest_h', 'rest_b')), 0, 'Vancouver''s day has not begun'
);
select is(private.give_birthday_gifts(tests.at(33, '12:00'), 50), 1, 'and then it does');

select tests.authenticate_as('owner_b');
select public.save_birthday_gift(tests.uid('rest_b'), null);
select tests.as_postgres();
select is(
  (select status::text from tests.gifts('guest_h', 'rest_b')), 'active',
  'who has it keeps it when the restaurant stops'
);

-- ---------------------------------------------------------------------------------------------
-- Telling them
-- ---------------------------------------------------------------------------------------------

delete from public.rewards where restaurant_id = tests.uid('rest_b') or guest_id = tests.uid('guest_h')
  or offer_id = tests.uid('offer_a') or issued_at > tests.at(100, '12:00');
insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
  wording_text_hash, source)
values (tests.uid('guest_g'), null, 'push', true, 'push-2026-12',
  encode(extensions.digest('wording', 'sha256'), 'hex'), 'app_settings');

create function tests.remind(p_day int, p_time time)
returns text[]
language sql
volatile
as $$
  select coalesce(array_agg(r.value ->> 'kind' order by r.ordinality), '{}')
  from jsonb_array_elements(private.reward_reminders(tests.at(p_day, p_time), 50)) with ordinality r
$$;

select is(tests.remind(13, '08:00'), '{}', 'nobody is told at night');

select tests.authenticate_as('owner_a');
select is(
  public.set_reminders(tests.uid('rest_a'), false) -> 'reminders', 'false', 'reminders go off'
);
select throws_ok(
  $$ select public.set_reminders(tests.uid('rest_a'), null) $$, '22023', null, 'or on, not neither'
);
select tests.as_postgres();
create temp table told as
select value as reminder
from jsonb_array_elements(private.reward_reminders(tests.at(13, '13:00'), 50));
select is(
  (select reminder - 'id' - 'phones' - 'expires_at' - 'reward_id' from told),
  '{"kind": "birthday", "title": "Birthday gift", "reward_description": "A free tiramisu",
    "points_spent": null, "restaurant_name": "Test Kitchen A", "timezone": "America/Toronto",
    "days_left": 17}',
  'the gift''s news goes out all the same: it is no reminder'
);
select is(
  (select row(m.status, m.automation_id, m.template_key)::text from public.messages m
   where m.id = (select (reminder ->> 'id')::uuid from told)),
  row('sending'::public.message_status, null::uuid, 'reward_birthday')::text, 'and is written down'
);
select tests.as_service();
select public.finish_reward_reminders(array[(select (m.id) from public.messages m
  where m.template_key = 'reward_birthday')]);
select tests.as_postgres();
select is(
  (select status::text from public.messages where template_key = 'reward_birthday'), 'sent',
  'as sent, once Expo took it'
);
select is(tests.remind(14, '13:00'), '{}', 'it is told once');
select is(tests.remind(24, '13:00'), '{}', 'with reminders off, nobody hears that it ends');
select tests.authenticate_as('owner_a');
select is(
  public.set_reminders(tests.uid('rest_a'), true) -> 'reminders', 'true', 'reminders go on again'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.automations
   where restaurant_id = tests.uid('rest_a') and kind = 'expiry_reminder'),
  1, 'in the same row'
);
select is(tests.remind(24, '13:00'), array['expiring'], 'and a week before the end the guest hears it');

update public.messages set status = 'suppressed', suppression_reason = 'no_consent';
update public.messages set dedupe_key = 'old:' || dedupe_key;
select is(
  tests.remind(20, '13:01'), '{}', 'a week after it was given the gift is no longer news'
);
select is(
  tests.remind(19, '13:00'), array['birthday'], 'until then it is, when another message came first'
);

select * from finish();
rollback;
