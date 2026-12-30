-- W8d: the win-back gift. The yes it needs, who gets it, when, and how seldom; what the owner sets;
-- and the notification. Restaurant A is in Toronto, B in Vancouver.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(62);

-- A moment some days from today, by the clock in Toronto.
create function tests.at(p_day int, p_time time)
returns timestamptz
language sql
stable
as $$ select ((now() at time zone 'America/Toronto')::date + p_day + p_time) at time zone 'America/Toronto' $$;

create function tests.gifts(p_guest text, p_rest text)
returns setof public.rewards
language sql
stable
security definer
as $$
  select w.* from public.rewards w join public.offers o on o.id = w.offer_id
  where o.kind = 'winback' and w.guest_id = tests.uid(p_guest) and w.restaurant_id = tests.uid(p_rest)
$$;

create function tests.gift(p_description text, p_since int default 30, p_days int default 14)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('title', 'We miss you', 'description', p_description,
    'min_spend_cents', null, 'dine_in_only', true, 'expiry_days', p_days, 'days_since_visit', p_since)
$$;

-- How many gifts are given at that moment.
create function tests.give(p_day int, p_time time default '12:00')
returns int
language sql
volatile
as $$ select private.give_winback_gifts(tests.at(p_day, p_time), 50) $$;

create function tests.visited(p_guest text, p_rest text, p_day int, p_time time default '19:00')
returns void
language sql
as $$
  update public.guest_restaurants
  set last_visit_at = tests.at(p_day, p_time), visit_count = greatest(visit_count, 1)
  where guest_id = tests.uid(p_guest) and restaurant_id = tests.uid(p_rest)
$$;

-- An answer, as update_consent() records it. No restaurant: Abar as a whole.
create function tests.answer(p_guest text, p_rest text, p_granted boolean, p_version text)
returns void
language sql
as $$
  insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
    wording_text_hash, source)
  select tests.uid(p_guest), case when p_rest is not null then tests.uid(p_rest) end, w.channel,
    p_granted, w.version, w.body_sha256, 'app_settings'
  from public.consent_wordings w where w.version = p_version
$$;

-- What goes out at that moment, and Expo takes it.
create function tests.tell(p_day int, p_time time default '12:05')
returns text[]
language plpgsql
volatile
as $$
declare
  v_told jsonb := private.reward_reminders(tests.at(p_day, p_time), 50);
begin
  perform public.finish_reward_reminders(
    array(select (r ->> 'id')::uuid from jsonb_array_elements(v_told) r)
  );
  return array(select r ->> 'kind' from jsonb_array_elements(v_told) r);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- The yes it needs
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(version order by version) from public.consent_wordings
   where channel = 'push' and body like '{restaurant} may send me offers and news by notification%'
     and body like '%no more than one message every 3 days%' and body like '%in my profile%'),
  array['offers-push-2026-12', 'promo-app-push-2026-12'],
  'both statements name the restaurant, how often, and where to stop it'
);
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_a'), 'push'), false,
  'a guest who said nothing did not agree'
);
select tests.answer('guest_g', null, true, 'push-2026-12');
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_a'), 'push'), false,
  'nor by saying yes to news of their rewards'
);
select tests.answer('guest_g', 'rest_a', true, 'push-2026-12');
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_a'), 'push'), false,
  'also when that yes was for one restaurant'
);
select tests.authenticate_as('guest_g');
select lives_ok(
  $$ select public.update_consent(tests.uid('rest_a'), 'push', true, 'offers-push-2026-12', 'app_settings') $$,
  'the switch in the app says it'
);
select throws_ok(
  $$ select public.update_consent(null, 'push', true, 'offers-push-2026-12', 'app_settings') $$,
  '22023', null, 'for one restaurant, never for all'
);
select is(
  public.get_my_account() #> '{consents,restaurants,0,push}',
  '{"granted": true, "wording_version": "offers-push-2026-12"}', 'and shows it on'
);
select tests.as_postgres();
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_a'), 'push'), true, 'a yes'
);
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_b'), 'push'), false,
  'to this restaurant alone'
);
select tests.answer('guest_g', 'rest_a', false, 'offers-push-2026-12');
select is(
  private.agreed_to_offers(tests.uid('guest_g'), tests.uid('rest_a'), 'push'), false,
  'until they take it back'
);
select is(
  private.takes_notifications(tests.uid('guest_g')), true, 'which stops nothing about their rewards'
);

-- ---------------------------------------------------------------------------------------------
-- Who may call them
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  'select public.give_winback_gifts()', '42501', null, 'a guest cannot hand out gifts'
);
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), tests.gift('A cake')) $$, '42501', null,
  'nor set a restaurant''s gift'
);
select tests.authenticate_as('owner_b');
select throws_ok(
  'select public.give_winback_gifts()', '42501', null, 'an owner cannot hand them out either'
);
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), null) $$, '42501', null,
  'nor stop another restaurant''s'
);
select tests.as_anon();
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), null) $$, '42501', null,
  'without an account there is nothing to set'
);
select tests.as_service();
select throws_ok(
  'select private.give_winback_gifts(now(), 1)', '42501', null, 'the server does not choose the moment'
);
select is(public.give_winback_gifts(), 0, 'without an offer, nobody gets a gift');

-- ---------------------------------------------------------------------------------------------
-- What the owner sets
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.get_automations(tests.uid('rest_a')) -> 'winback_gift', 'null', 'at first there is none'
);
select is(
  public.save_winback_gift(tests.uid('rest_a'), tests.gift('  A free   tiramisu ', 45, 10))
    #- '{winback_gift,id}',
  '{"birthday_gift": null, "winback_gift": {"title": "We miss you", "description": "A free tiramisu",
    "min_spend_cents": null, "dine_in_only": true, "expiry_days": 10, "days_since_visit": 45},
    "reminders": true}',
  'the owner sets one, and reads it back tidied'
);
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), tests.gift('A cake', 6)) $$, '22023', null,
  'a guest who came last week did not stop coming'
);
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), tests.gift('A cake') - 'days_since_visit') $$,
  '22023', null, 'and the days are asked for'
);
select throws_ok(
  $$ select public.save_winback_gift(tests.uid('rest_a'), tests.gift('')) $$, '22023', null,
  'a gift is something'
);
select is(
  public.save_winback_gift(tests.uid('rest_a'), null) -> 'winback_gift', 'null', 'it can be stopped'
);
select is(
  public.save_winback_gift(tests.uid('rest_a'), tests.gift('A free tiramisu'))
    #>> '{winback_gift,days_since_visit}',
  '30', 'and started again'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), tests.gift('A cake')) #>> '{winback_gift,description}',
  'A free tiramisu', 'the birthday gift is another one'
);
select is(
  public.save_birthday_gift(tests.uid('rest_a'), null) #>> '{winback_gift,description}',
  'A free tiramisu', 'and stops by itself'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.offers where restaurant_id = tests.uid('rest_a') and kind = 'winback'),
  1, 'it is the same offer all along'
);

-- ---------------------------------------------------------------------------------------------
-- Who gets it
-- ---------------------------------------------------------------------------------------------

delete from public.rewards;
select tests.visited('guest_g', 'rest_a', -40);
select tests.visited('guest_h', 'rest_a', 200);
select tests.visited('guest_h', 'rest_b', 200);

select is(tests.give(1), 0, 'nobody who did not say yes to offers gets one');
select tests.answer('guest_g', 'rest_a', true, 'promo-app-push-2026-12');
select is(tests.give(0), 0, 'nor who sits there now, with an order the kitchen has yet to take');
select tests.visited('guest_g', 'rest_a', 0);
select is(tests.give(29), 0, 'a day early is too early');
select is(tests.give(30, '08:59'), 0, 'nor is it given at night, when nobody can be told');

update public.guest_restaurants set visit_count = 0
where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a');
select is(tests.give(30), 0, 'someone who has never been there gets none');
update public.guest_restaurants set visit_count = 1
where guest_id = tests.uid('guest_g') and restaurant_id = tests.uid('rest_a');

update public.restaurants set status = 'paused' where id = tests.uid('rest_a');
select is(tests.give(30), 0, 'a restaurant that is closed for a while gives none');
update public.restaurants set status = 'live' where id = tests.uid('rest_a');

insert into private.feature_switches (feature, enabled) values ('automations', false);
select is(tests.give(30), 0, 'Abar can switch them off for every restaurant');
delete from private.feature_switches where feature = 'automations';

update public.push_tokens set disabled_at = now() where user_id = tests.uid('guest_g');
select is(tests.give(30), 0, 'nor does someone whose phone lost the app');
update public.push_tokens set disabled_at = null where user_id = tests.uid('guest_g');

select tests.answer('guest_g', null, false, 'push-2026-12');
select is(tests.give(30), 0, 'or who switched all notifications off');
select tests.answer('guest_g', null, true, 'push-2026-12');

insert into public.messages (guest_id, restaurant_id, template_key, dedupe_key, status, scheduled_for)
values (tests.uid('guest_g'), tests.uid('rest_a'), 'reward_ready', 'lately', 'sent', tests.at(28, '12:00'));
select is(tests.give(30), 0, 'or who heard from the restaurant two days ago');
delete from public.messages where dedupe_key = 'lately';

insert into public.rewards (id, offer_id, guest_id, restaurant_id, code, issued_at, expires_at, rules_snapshot)
values (tests.uid('waiting'), tests.uid('offer_a'), tests.uid('guest_g'), tests.uid('rest_a'), 'ABC234',
  tests.at(20, '12:00'), tests.at(30, '20:00'), '{}');
select is(tests.give(30), 0, 'or who has a gift there already');
update public.rewards set expires_at = tests.at(30, '11:00') where id = tests.uid('waiting');

select is(
  private.give_winback_gifts(tests.at(30, '12:00'), 0), 0,
  'nothing is given beyond what the server asks for'
);
select is(tests.give(30), 1, 'thirty days after the last visit, the guest gets it');
select is(
  (select row(title, description, status::text, starts_at, points_spent, issued_at)::text
   from tests.gifts('guest_g', 'rest_a')),
  row('We miss you', 'A free tiramisu', 'active', null::timestamptz, null::int, tests.at(30, '12:00'))::text,
  'to use at once'
);
select is(
  (select expires_at from tests.gifts('guest_g', 'rest_a')), tests.at(45, '00:00') - interval '1 second',
  'for fourteen days, the last one whole'
);
select is(
  (select rules_snapshot from tests.gifts('guest_g', 'rest_a')),
  '{"kind": "winback", "minSpendCents": null, "dineInOnly": true, "validDays": null,
    "validTime": null, "expiryDays": 14}',
  'under the rules of that day'
);

-- ---------------------------------------------------------------------------------------------
-- Telling them
-- ---------------------------------------------------------------------------------------------

select tests.answer('guest_g', 'rest_a', false, 'offers-push-2026-12');
select is(tests.tell(30), '{}', 'who took the yes back meanwhile is not told');
select tests.answer('guest_g', 'rest_a', true, 'offers-push-2026-12');
select tests.visited('guest_g', 'rest_a', 30, '12:02');
select is(tests.tell(30), '{}', 'nor someone who came back before they heard');
select tests.visited('guest_g', 'rest_a', 0);

create temp table told as
select value as reminder from jsonb_array_elements(private.reward_reminders(tests.at(30, '12:05'), 50));
select is(
  (select reminder - 'id' - 'phones' - 'expires_at' - 'reward_id' from told),
  '{"kind": "winback", "title": "We miss you", "reward_description": "A free tiramisu",
    "points_spent": null, "restaurant_name": "Test Kitchen A", "timezone": "America/Toronto",
    "days_left": 14}',
  'the guest hears of it, with what the notification says'
);
select is(
  (select row(m.status, a.kind, m.template_key)::text from public.messages m
   left join public.automations a on a.id = m.automation_id
   where m.id = (select (reminder ->> 'id')::uuid from told)),
  row('sending'::public.message_status, 'winback'::public.automation_kind, 'reward_winback')::text,
  'and it is written down, as the restaurant''s win-back'
);
select tests.as_service();
select public.finish_reward_reminders(
  array(select m.id from public.messages m where m.template_key = 'reward_winback')
);
select tests.as_postgres();
select is(
  (select status::text from public.messages where template_key = 'reward_winback'), 'sent',
  'as sent, once Expo took it'
);
select is(tests.tell(31), '{}', 'it is told once');
select is(tests.tell(37), array['expiring'], 'a week before the end they hear that, like of any reward');

-- ---------------------------------------------------------------------------------------------
-- How seldom
-- ---------------------------------------------------------------------------------------------

select is(tests.give(300), 0, 'who stays away gets no second one, however long');
select tests.visited('guest_g', 'rest_a', 60);
select is(tests.give(95), 0, 'who came back and left again gets none within half a year');
select is(tests.give(211), 1, 'and one after it');

-- Two restaurants at once: one a day, the one they were at last before the other.
delete from public.rewards;
delete from public.messages;
select tests.authenticate_as('owner_b');
select public.save_winback_gift(tests.uid('rest_b'), tests.gift('A free coffee', 60));
select tests.as_postgres();
select tests.answer('guest_h', null, true, 'push-2026-12');
select tests.answer('guest_h', 'rest_a', true, 'offers-push-2026-12');
select tests.answer('guest_h', 'rest_b', true, 'offers-push-2026-12');
select tests.visited('guest_g', 'rest_a', 400);
select tests.visited('guest_h', 'rest_a', 210);
select tests.visited('guest_h', 'rest_b', 211);
select is(
  array[tests.give(300), tests.give(300, '12:01')], array[1, 0],
  'a guest of two places gets one gift a day'
);
select is(
  (select count(*)::int from tests.gifts('guest_h', 'rest_b')), 1, 'first where they were at last'
);
select is(tests.tell(300), array['winback'], 'and hears of it');
select is(tests.give(301), 1, 'the other the day after');
select is((select count(*)::int from tests.gifts('guest_h', 'rest_a')), 1, 'from the other place');
select is(tests.tell(301), array['winback'], 'and of that');

-- The restaurant's own hours: at half past 10 in Toronto it is before 9 in Vancouver.
delete from public.rewards;
delete from public.messages;
select tests.visited('guest_h', 'rest_a', 400);
select is(
  array[tests.give(320, '10:30'), tests.give(320, '12:00')], array[0, 1],
  'Vancouver''s gifts wait for Vancouver''s morning'
);

select tests.authenticate_as('owner_b');
select public.save_winback_gift(tests.uid('rest_b'), null);
select tests.as_postgres();
select is(
  (select status::text from tests.gifts('guest_h', 'rest_b')), 'active',
  'who has it keeps it when the restaurant stops'
);

select * from finish();
rollback;
