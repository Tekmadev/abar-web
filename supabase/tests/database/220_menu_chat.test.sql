-- W5b: the menu chat's database side. The Edge Function begins and finishes each question with the
-- service role; limits, ownership and what is kept are decided here.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(60);

create temp table answers (name text primary key, answer jsonb);
grant all on answers to anon, authenticated, service_role;

create function tests.answer(p_name text, p_path text)
returns text
language sql
as $$ select answer #>> p_path::text[] from answers where name = p_name $$;

-- begin_menu_chat() at A, kept under a name.
create function tests.ask(
  p_name text,
  p_user text,
  p_question text default 'What is popular?',
  p_session uuid default null,
  p_address text default '203.0.113.7',
  p_slug text default 'test-a'
)
returns jsonb
language plpgsql
as $$
declare
  v_answer jsonb;
begin
  v_answer := public.begin_menu_chat(
    p_slug, case when p_user is null then null else tests.uid(p_user) end, p_address, p_session, p_question
  );
  insert into answers values (p_name, v_answer)
    on conflict (name) do update set answer = excluded.answer;
  return v_answer;
end;
$$;

-- finish_menu_chat() for a question asked above.
create function tests.finish(
  p_name text,
  p_outcome public.chat_outcome default 'answered',
  p_answer text default 'The lasagna is popular.',
  p_stopped_by text default null
)
returns void
language sql
as $$
  select public.finish_menu_chat(
    tests.answer(p_name, '{question_id}')::uuid, p_outcome, 'general', p_answer,
    array[tests.uid('item_a_published')], p_stopped_by, 'test-model', 100, 2000, 300, 80, 900
  )
$$;

-- How many of these many questions in a row were taken.
create function tests.ask_often(p_times int, p_user text, p_address text, p_slug text default 'test-a')
returns int
language plpgsql
as $$
declare
  v_taken int := 0;
begin
  for i in 1..p_times loop
    if (tests.ask('often', p_user, 'Again?', null, p_address, p_slug) ->> 'ok')::boolean then
      v_taken := v_taken + 1;
    end if;
  end loop;
  return v_taken;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may call it
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.begin_menu_chat('test-a', tests.uid('guest_g'), null, null, 'Hi')$$,
  '42501', null, 'a signed-in diner cannot begin a question themselves'
);
select throws_ok(
  $$select public.finish_menu_chat(tests.uid('x'), 'answered', 'general', 'Hi', null, null, 'm', 1, 1, 1, 1, 1)$$,
  '42501', null, 'nor write an answer'
);
select throws_ok('select public.menu_chat_upkeep()', '42501', null, 'nor run the upkeep');
select tests.as_anon();
select throws_ok(
  $$select public.begin_menu_chat('test-a', null, null, null, 'Hi')$$,
  '42501', null, 'nor can anyone without a session'
);
select tests.as_service();
select throws_ok(
  'select * from private.chat_address_questions', '42501', null,
  'server code cannot read the counted addresses'
);
select throws_ok(
  'select * from private.chat_address_keys', '42501', null, 'nor the keys that hash them'
);

-- ---------------------------------------------------------------------------------------------
-- A first question
-- ---------------------------------------------------------------------------------------------

select is(tests.ask('first', null, E'  What  is\n popular? ') ->> 'ok', 'true', 'anyone can ask, without an account');
select is(tests.answer('first', '{question}'), 'What is popular?', 'spaces are tidied');
select is(tests.answer('first', '{questions_left}'), '19', '20 questions to a conversation');
select is(tests.answer('first', '{history}'), '[]', 'with nothing said before');
select is(tests.answer('first', '{dietary_prefs}'), '[]', 'and no preferences');
select tests.as_postgres();
select results_eq(
  $$select restaurant_id, user_id, guest_id, message_count from public.chat_sessions
    where id = tests.answer('first', '{session_id}')::uuid$$,
  $$values (tests.uid('rest_a'), null::uuid, null::uuid, 1)$$,
  'the conversation is kept, with nobody''s name on it'
);
select results_eq(
  $$select role::text, content, model from public.chat_messages
    where id = tests.answer('first', '{question_id}')::uuid$$,
  $$values ('user', 'What is popular?', null::text)$$,
  'with the question'
);
select is(
  (select count(*)::int from private.chat_address_questions), 1, 'it counts for the address it came from'
);
select ok(
  not exists (
    select 1 from private.chat_address_questions q
    where position('203.0.113.7'::bytea in q.address_hash) > 0
      or q.address_hash = extensions.digest('203.0.113.7', 'sha256')
  ),
  'which is kept only as a hash with a key'
);

select tests.as_service();
select is(tests.ask('gone', null, p_slug => 'test-d') ->> 'error', 'unavailable', 'a restaurant that is not live has no chat');
select is(tests.ask('gone', null, p_slug => 'nowhere') ->> 'error', 'unavailable', 'nor one that does not exist');
select throws_ok(
  $$select tests.ask('empty', null, '   ')$$, '22023', null, 'an empty question is refused'
);
select throws_ok(
  $$select tests.ask('long', null, repeat('a', 501))$$, '22023', null, 'and one over 500 characters'
);
select lives_ok($$select tests.ask('long', null, repeat('a', 500))$$, '500 characters is fine');

-- ---------------------------------------------------------------------------------------------
-- Contact details
-- ---------------------------------------------------------------------------------------------

select is(
  tests.ask('details', null, 'Call me at (416) 555-0101 or +1 416.555.0102, or gita@example.test. Anything under 20?') ->> 'question',
  'Call me at [number] or [number], or [email] Anything under 20?',
  'phone numbers and email addresses are taken out before anything is kept or sent on'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.chat_messages where content ~ '555|example\.test'), 0,
  'and are nowhere in the log'
);
select tests.as_service();

-- ---------------------------------------------------------------------------------------------
-- The answer, and the conversation so far
-- ---------------------------------------------------------------------------------------------

select lives_ok($$select tests.finish('first')$$, 'an answer is kept');
select lives_ok($$select tests.finish('first', p_answer => 'Another answer')$$, 'a second one for the same question is ignored');
select tests.as_postgres();
select results_eq(
  $$select role::text, content, item_ids, outcome::text, topic::text, model, input_tokens,
      cache_read_tokens, cache_write_tokens, output_tokens, duration_ms
    from public.chat_messages where answer_to = tests.answer('first', '{question_id}')::uuid$$,
  $$values ('assistant', 'The lasagna is popular.', array[tests.uid('item_a_published')], 'answered',
      'general', 'test-model', 100, 2000, 300, 80, 900)$$,
  'with its dishes and what it cost'
);
select tests.as_service();
select throws_ok(
  $$select public.finish_menu_chat(tests.uid('nothing'), 'answered', 'general', 'Hi', null, null, 'm', 1, 1, 1, 1, 1)$$,
  '22023', null, 'an answer needs its question'
);

select is(
  tests.ask('second', null, 'And vegetarian?', tests.answer('first', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('first', '{session_id}'), 'the next question goes on in the same conversation'
);
select is(tests.answer('second', '{questions_left}'), '18', 'with one question fewer left');
select is(
  (select answer -> 'history' from answers where name = 'second'),
  jsonb_build_array(jsonb_build_object(
    'question', 'What is popular?', 'answer', 'The lasagna is popular.', 'outcome', 'answered',
    'item_ids', jsonb_build_array(tests.uid('item_a_published'))
  )),
  'and what was said before'
);
select tests.finish('second', 'ask_server', 'This is safe for you', 'safe_claim');
select is(
  tests.ask('third', null, 'Sure?', tests.answer('first', '{session_id}')::uuid) #>> '{history,1,answer}',
  '', 'words that were stopped are not kept, nor given back'
);
select is(
  tests.answer('third', '{history,1,outcome}'), 'ask_server', 'only that the diner was sent to their server'
);
select is(
  jsonb_array_length(tests.ask('fourth', null, 'Hm?', tests.answer('first', '{session_id}')::uuid) -> 'history'),
  2, 'a question that got no answer is left out'
);
select is(
  tests.answer('fourth', '{earlier_questions}')::jsonb -> -1, '"Sure?"'::jsonb,
  'but still counts as something they said: it may have named an allergy'
);
select is(
  jsonb_array_length(tests.answer('fourth', '{earlier_questions}')::jsonb), 3,
  'as does every question before it, without the one just asked'
);

-- ---------------------------------------------------------------------------------------------
-- Whose conversation it is
-- ---------------------------------------------------------------------------------------------

select isnt(
  tests.ask('other_place', null, 'Hi', tests.answer('first', '{session_id}')::uuid, p_slug => 'test-b') ->> 'session_id',
  tests.answer('first', '{session_id}'), 'another restaurant starts a conversation of its own'
);
select is(tests.answer('other_place', '{history}'), '[]', 'with nothing from the first');

select tests.as_postgres();
update public.guests set dietary_prefs = '{gluten_free,peanut}' where id = tests.uid('guest_g');
select tests.as_service();
select is(
  tests.ask('gita', 'guest_g', 'Hi') -> 'dietary_prefs', '["gluten_free", "peanut"]'::jsonb,
  'a guest''s saved preferences come along'
);
select tests.as_postgres();
select results_eq(
  $$select user_id, guest_id from public.chat_sessions where id = tests.answer('gita', '{session_id}')::uuid$$,
  $$values (tests.uid('guest_g'), tests.uid('guest_g'))$$,
  'and the conversation is linked to them where they have joined'
);
select tests.as_service();
select tests.ask('gita_b', 'guest_g', 'Hi', p_slug => 'test-b');
select tests.as_postgres();
select results_eq(
  $$select user_id, guest_id from public.chat_sessions where id = tests.answer('gita_b', '{session_id}')::uuid$$,
  $$values (tests.uid('guest_g'), null::uuid)$$,
  'but not where they have not'
);
select tests.as_service();
select isnt(
  tests.ask('hari', 'guest_h', 'Hi', tests.answer('gita', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('gita', '{session_id}'), 'someone else who has its id gets a new one'
);
select isnt(
  tests.ask('nobody', null, 'Hi', tests.answer('gita', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('gita', '{session_id}'), 'so does someone who is not signed in'
);
select is(
  tests.ask('signed_in', 'guest_h', 'Hi', tests.answer('nobody', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('nobody', '{session_id}'), 'signing in halfway keeps the conversation'
);
select isnt(
  tests.ask('signed_out', null, 'Hi', tests.answer('nobody', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('nobody', '{session_id}'), 'which is theirs from then on'
);

select tests.as_postgres();
update public.chat_sessions set last_message_at = now() - interval '25 hours'
where id = tests.answer('gita', '{session_id}')::uuid;
select tests.as_service();
select isnt(
  tests.ask('next_day', 'guest_g', 'Hi', tests.answer('gita', '{session_id}')::uuid) ->> 'session_id',
  tests.answer('gita', '{session_id}'), 'a conversation ends a day after its last question'
);

-- ---------------------------------------------------------------------------------------------
-- Limits
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.chat_sessions set message_count = 19 where id = tests.answer('next_day', '{session_id}')::uuid;
select tests.as_service();
select is(
  tests.ask('last', 'guest_g', 'Hi', tests.answer('next_day', '{session_id}')::uuid) ->> 'questions_left',
  '0', 'the 20th question of a conversation is its last'
);
select is(
  tests.ask('full', 'guest_g', 'Hi', tests.answer('next_day', '{session_id}')::uuid) ->> 'error',
  'session_full', 'the 21st is refused'
);
-- Gita asked 4 above (gita, gita_b, next_day, last), and 1 in the helpers.
select is(
  tests.ask_often(60, 'guest_g', '203.0.113.7')
    + (select count(*)::int from answers where name in ('gita', 'gita_b', 'next_day', 'last')) + 1,
  60, 'an account asks at most 60 a day, over all its conversations'
);
select is(tests.answer('often', '{error}'), 'daily_limit', 'and is told so');

select is(tests.ask_often(45, null, '198.51.100.4'), 40, 'one address without an account asks at most 40 in 10 minutes');
select is(tests.answer('often', '{error}'), 'too_many_questions', 'and is told so');
select is(tests.ask_often(1, null, '198.51.100.5'), 1, 'another address is not held back by it');
select is(tests.ask_often(1, 'guest_h', '198.51.100.4'), 1, 'nor is a guest with an account behind the same one');
select is(tests.ask_often(1, 'anon_x', '198.51.100.4'), 0, 'an anonymous session is');
select is(
  tests.ask_often(30, null, '2001:db8:1:2::1') + tests.ask_often(30, null, '2001:db8:1:2:ffff::9'),
  40, 'one IPv6 network counts as one address'
);
select is(
  tests.ask_often(30, null, 'nonsense') + tests.ask_often(30, null, null),
  40, 'addresses nobody can read count together'
);
select is(tests.ask_often(1, null, null, 'test-b'), 1, 'for each restaurant apart');

select tests.as_postgres();
update private.chat_restaurant_days set questions = 2000 where restaurant_id = tests.uid('rest_b');
select tests.as_service();
select is(
  tests.ask('busy', 'guest_h', 'Hi', p_slug => 'test-b') ->> 'error', 'too_many_questions',
  'a restaurant''s chat answers at most 2000 questions a day'
);

-- ---------------------------------------------------------------------------------------------
-- Upkeep
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.chat_sessions set created_at = now() - interval '91 days'
where id = tests.answer('first', '{session_id}')::uuid;
update private.chat_address_questions set asked_at = now() - interval '25 hours';
insert into private.chat_address_keys (day) values ((now() at time zone 'utc')::date - 1);
insert into private.chat_restaurant_days values (tests.uid('rest_a'), (now() at time zone 'utc')::date - 8, 5);
select tests.as_service();
select tests.finish('gita');
insert into answers values ('upkeep', public.menu_chat_upkeep());
select is(
  (select answer from answers where name = 'upkeep'),
  '{"conversations_deleted": 1, "usage": [{"model": "test-model", "answers": 1, "stopped": 0,
    "input_tokens": 100, "cache_read_tokens": 2000, "cache_write_tokens": 300, "output_tokens": 80}]}'::jsonb,
  'the upkeep deletes conversations after 90 days and adds up the last day'
);
select tests.as_postgres();
select is(
  (select count(*)::int from public.chat_messages
   where id = tests.answer('first', '{question_id}')::uuid or answer_to = tests.answer('first', '{question_id}')::uuid),
  0, 'with everything said in them'
);
select results_eq(
  $$select (select count(*)::int from private.chat_address_questions),
      (select count(*)::int from private.chat_address_keys where day < (now() at time zone 'utc')::date),
      (select count(*)::int from private.chat_restaurant_days where day < (now() at time zone 'utc')::date)$$,
  $$values (0, 0, 0)$$,
  'and forgets the addresses it counted, with the old keys'
);

select * from finish();
rollback;
