-- One switch for a feature, for every restaurant (20270102090000_feature_switches). The menu chat
-- is the first: the profile says whether a guest may ask, and begin_menu_chat() follows the same
-- switch, so the website, the app and the Edge Function cannot disagree.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(19);

-- ---------------------------------------------------------------------------------------------
-- Nobody reads or writes the switches but the database itself
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok('select * from private.feature_switches', '42501', null, 'anon cannot read the switches');
select tests.authenticate_as('owner_a');
select throws_ok(
  'select * from private.feature_switches', '42501', null, 'nor can an owner'
);
select throws_ok(
  $$update private.feature_switches set enabled = false$$, '42501', null, 'nor switch one'
);
select tests.as_service();
select throws_ok(
  'select * from private.feature_switches', '42501', null, 'nor can server code'
);
select tests.as_postgres();
select ok(
  (select c.relrowsecurity from pg_class c where c.oid = 'private.feature_switches'::regclass),
  'with row level security on, and no policy'
);

-- ---------------------------------------------------------------------------------------------
-- The chat starts on
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select is(
  (select enabled from private.feature_switches where feature = 'ai_menu_chat'),
  true, 'the chat is switched on'
);
select throws_ok(
  $$insert into private.feature_switches (feature, enabled) values ('teleport', true)$$,
  '23514', null, 'only a known feature has a switch'
);

select tests.as_anon();
select is(
  (select menu_chat from public.get_restaurant_profile('test-a')),
  true, 'guests may ask at a live restaurant'
);

select tests.authenticate_as('owner_d');
select is(
  (select menu_chat from public.get_restaurant_profile('test-d')),
  false, 'not at a draft its owner previews'
);

select tests.as_postgres();
update public.restaurants set status = 'paused' where id = tests.uid('rest_b');
select tests.as_anon();
select is(
  (select menu_chat from public.get_restaurant_profile('test-b')),
  false, 'nor at one closed for a while'
);

select tests.as_service();
select is(
  public.begin_menu_chat('test-a', null, '203.0.113.7', null, 'What is popular?') ->> 'ok',
  'true', 'a question is begun'
);

-- ---------------------------------------------------------------------------------------------
-- Switched off
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update private.feature_switches set enabled = false, changed_at = now() where feature = 'ai_menu_chat';

select tests.as_anon();
select is(
  (select menu_chat from public.get_restaurant_profile('test-a')),
  false, 'the profile says nobody may ask'
);
select is(
  (select name from public.get_restaurant_profile('test-a')),
  'Test Kitchen A', 'and the rest of the profile is as before'
);

select tests.as_service();
select is(
  public.begin_menu_chat('test-a', null, '203.0.113.7', null, 'What is popular?'),
  '{"ok": false, "error": "unavailable"}'::jsonb,
  'a question is refused, whoever sends it'
);
select is(
  public.begin_menu_chat('test-a', tests.uid('guest_g'), null, null, 'What is popular?'),
  '{"ok": false, "error": "unavailable"}'::jsonb,
  'also from someone signed in'
);

select tests.as_postgres();
select is(private.has_feature(tests.uid('rest_a'), 'ai_menu_chat'), false, 'the feature is off');
select is(
  private.has_feature(tests.uid('rest_a'), 'loyalty_points'), true,
  'a feature without a switch is on, as before'
);

-- ---------------------------------------------------------------------------------------------
-- And on again
-- ---------------------------------------------------------------------------------------------

update private.feature_switches set enabled = true, changed_at = now() where feature = 'ai_menu_chat';
select tests.as_anon();
select is(
  (select menu_chat from public.get_restaurant_profile('test-a')),
  true, 'switched on again, guests may ask'
);
select tests.as_service();
select is(
  public.begin_menu_chat('test-a', null, '203.0.113.7', null, 'And for dessert?') ->> 'ok',
  'true', 'and questions are begun again'
);

select * from finish();
rollback;
