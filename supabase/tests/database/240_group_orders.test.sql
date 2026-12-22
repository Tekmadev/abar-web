-- Group orders: who gets in, the shared order, sending a round, who owes and earns what, and what
-- each member, the restaurant and everybody else can read.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(174);

-- ---------------------------------------------------------------------------------------------
-- The table: Gita (host), Hari, Ines and Jon finished signing up; Kim did not
-- ---------------------------------------------------------------------------------------------

insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at)
select tests.uid(u.name), 'authenticated', 'authenticated', u.phone, now(), '{}', '{}', now(), now()
from (values ('guest_i', '14165550141'), ('guest_j', '14165550142'), ('guest_k', '14165550143'))
  as u (name, phone);
insert into public.guests (id, user_id, first_name, phone_e164, email)
select tests.uid(u.name), tests.uid(u.name), u.first_name, u.phone, u.email
from (values
  ('guest_i', 'Ines', '+14165550141', 'ines@example.test'),
  ('guest_j', 'Jon', '+14165550142', 'jon@example.test'),
  ('guest_k', 'Kim', '+14165550143', null)
) as u (name, first_name, phone, email);
update public.guests set email = 'gita@example.test' where id = tests.uid('guest_g');
update public.guests set email = 'hari@example.test' where id = tests.uid('guest_h');
insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
select tests.uid(g), 'terms-2026-12', 'privacy-2026-12', 'app_sign_up'
from unnest(array['guest_i', 'guest_j']) g;

-- Spaghetti at A is served all day, and A gives points.
update public.menu_sections set availability_id = null where id = tests.uid('section_a_published');
insert into public.dining_tables (id, restaurant_id, label)
values (tests.uid('table_a2'), tests.uid('rest_a'), '14');

-- CartLineInput: the spaghetti at A, half or full (1200, 1800), with tomato or cream (0, 200).
create function tests.dish(p_size text, p_sauce text, p_quantity int default 1, p_notes text default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'itemId', tests.uid('item_a_published'),
    'variantId', tests.uid('variant_a_published_' || p_size),
    'optionIds', jsonb_build_array(tests.uid('option_a_' || p_sauce)),
    'quantity', p_quantity,
    'notes', p_notes
  )
$$;

-- What each call answered, by a name, and the group under test.
create temporary table said (name text primary key, answer jsonb);
grant select, insert, update, delete on said to authenticated;
grant select on said to service_role;
create function tests.say(p_name text, p_answer jsonb)
returns jsonb
language sql
as $$
  insert into said values (p_name, p_answer)
  on conflict (name) do update set answer = excluded.answer
  returning answer
$$;
create function tests.said(p_name text, p_path text[] default '{}')
returns text
language sql
stable
as $$ select answer #>> p_path from said where name = p_name $$;
create function tests.grp()
returns uuid
language sql
stable
as $$ select (answer ->> 'group_id')::uuid from said where name = 'group' $$;
-- Where the group is, as every answer says it.
create function tests.place()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'restaurant', answer #> '{group,restaurant}', 'table_label', answer #> '{group,table_label}'
  )
  from said where name = 'group'
$$;
-- A member's id, as Gita's phone knows it.
create function tests.member(p_guest text)
returns uuid
language sql
stable
security definer
as $$
  select m.id from private.group_members m
  where m.group_id = tests.grp() and m.guest_id = tests.uid(p_guest)
$$;
-- "Gita 1200, Hari 600" for the bill's parts as the group answer gives them.
create function tests.parts(p_group jsonb)
returns text
language sql
stable
as $$
  select string_agg(m ->> 'first_name' || ' ' || (p ->> 'cents'), ', ' order by (m ->> 'seat')::int)
  from jsonb_array_elements(p_group #> '{bill,parts}') p
  join jsonb_array_elements(p_group -> 'members') m on m ->> 'id' = p ->> 'member_id'
$$;
-- The group as it is, for its host.
create function tests.host_view()
returns jsonb
language sql
stable
security definer
as $$
  select private.group_json(g, m) from private.group_orders g
  join private.group_members m on m.group_id = g.id and m.is_host
  where g.id = tests.grp()
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- The tables are out of reach
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(distinct c.relname || ' ' || r || ' ' || p order by c.relname || ' ' || r || ' ' || p)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join unnest(array['anon', 'authenticated', 'service_role']) r
   cross join unnest(array['select', 'insert', 'update', 'delete']) p
   where n.nspname = 'private' and c.relname like 'group\_%' and c.relkind = 'r'
     and has_table_privilege(r, c.oid, p)),
  null,
  'nobody reads or writes a group table directly'
);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'private' and c.relname like 'group\_%' and c.relkind = 'r' and c.relrowsecurity),
  4,
  'the four group tables have row level security on'
);

-- ---------------------------------------------------------------------------------------------
-- Starting
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$ select public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start')) $$,
  '42501', null, 'a visitor without a session cannot start a group'
);
select throws_ok(
  $$ select public.find_table_groups(tests.uid('table_a')) $$,
  '42501', null, 'nor look for one'
);

select tests.authenticate_as_anonymous('anon_x');
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start')),
  '{"ok": false, "error": "sign_up_first"}'::jsonb,
  'an anonymous session signs up first'
);
select tests.authenticate_as('guest_k');
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start')) ->> 'error',
  'sign_up_first', 'so does a guest who did not finish signing up'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$ select public.start_group_order('test-a', tests.uid('table_a'), null) $$,
  '22023', null, 'a start needs its request id'
);
select is(
  public.start_group_order('test-a', tests.uid('table_b'), tests.uid('start')) ->> 'error',
  'table_not_found', 'another restaurant''s table is not found'
);
select is(
  public.start_group_order('test-d', tests.uid('table_a'), tests.uid('start')) ->> 'error',
  'restaurant_unavailable', 'a draft restaurant has no groups'
);
select is(public.get_my_group_order(), null, 'nobody is in a group yet');

select ok(
  (tests.say('group', public.start_group_order('TEST-A', tests.uid('table_a'), tests.uid('start'))) -> 'ok')::boolean,
  'Gita starts a group at table 12'
);
select is(tests.said('group', '{status}'), 'in', 'she is in it');
select is(tests.said('group', '{group,host}'), tests.said('group', '{group,me}'), 'as its host');
select is(tests.said('group', '{group,table_label}'), '12', 'at her table');
select is(tests.said('group', '{group,status}'), 'open', 'and it is open');
select ok(
  tests.said('group', '{group,code}') ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{16}$',
  'with a code for her link that nobody can guess'
);
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start')) ->> 'group_id',
  tests.said('group', '{group_id}'), 'the same request answers with the same group'
);
select is(
  public.start_group_order('test-a', tests.uid('table_a2'), tests.uid('start again')) ->> 'error',
  'in_another_group', 'she cannot be in a second one'
);

-- ---------------------------------------------------------------------------------------------
-- Getting in: the link at once, the table's code only through the host
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');
select is(public.get_group_order(tests.grp()), '{"ok": false, "error": "not_found"}'::jsonb,
  'someone who is not in the group reads nothing');
select is(
  public.save_group_line(tests.grp(), tests.uid('line h'), tests.dish('full', 'tomato')),
  '{"ok": false, "error": "not_found"}'::jsonb, 'nor adds a dish'
);
select is(public.join_group_order('22222222ABCDEFGH') ->> 'error', 'not_found', 'a made-up code opens nothing');
select is(
  (select jsonb_agg(k order by k) from jsonb_array_elements(public.find_table_groups(tests.uid('table_a'))) g,
    jsonb_object_keys(g) k),
  '["id", "started_at"]'::jsonb, 'the table''s code says that there is a group and when it started, no more'
);
select is(public.find_table_groups(tests.uid('table_a2')), '[]'::jsonb, 'and nothing at another table');
select is(
  tests.say('hari', public.join_group_order(lower(tests.said('group', '{group,code}')))) ->> 'status',
  'in', 'Hari joins with the link'
);
select is(tests.said('hari', '{group,code}'), null, 'who is not the host does not see its code');
select is(
  (select string_agg(m ->> 'first_name', ', ') from jsonb_array_elements((select answer #> '{group,members}' from said where name = 'hari')) m),
  'Gita, Hari', 'he sees who is there'
);
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'status', 'in', 'joining twice changes nothing');

select tests.authenticate_as('guest_k');
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'error', 'sign_up_first',
  'Kim signs up first, link or not');
select is(public.ask_to_join_group(tests.grp()) ->> 'error', 'sign_up_first', 'also to ask');

select tests.authenticate_as('guest_i');
select is(
  public.ask_to_join_group(tests.grp()),
  jsonb_build_object('ok', true, 'group_id', tests.grp(), 'status', 'asking', 'group', null)
    || tests.place(),
  'Ines scanned the table''s code and asks; until she is in she sees nothing of the group'
);
select is(public.get_group_order(tests.grp()) -> 'group', 'null'::jsonb, 'nor by reading it again');
select is(
  public.get_my_group_order(),
  jsonb_build_object('ok', true, 'group_id', tests.grp(), 'status', 'asking', 'group', null)
    || tests.place(),
  'her phone finds its way back to the question, and to where she asked it'
);
select is(
  public.save_group_line(tests.grp(), tests.uid('line i'), tests.dish('full', 'tomato')) ->> 'error',
  'not_found', 'she cannot add a dish yet'
);
select is(public.answer_join_request(tests.grp(), tests.member('guest_i'), true) ->> 'error', 'not_found',
  'nor let herself in');

select tests.authenticate_as('guest_h');
select is(
  (select count(*)::int from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,members}')),
  2, 'the others are not told who is asking'
);
select is(public.answer_join_request(tests.grp(), tests.member('guest_i'), true) ->> 'error', 'not_host',
  'only the host lets someone in');

select tests.authenticate_as('guest_g');
select is(
  (select m ->> 'first_name' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,members}') m
   where m ->> 'status' = 'asking'),
  'Ines', 'Gita sees that Ines is asking'
);
select ok((public.answer_join_request(tests.grp(), tests.member('guest_i'), false) -> 'ok')::boolean, 'and says no');
select tests.authenticate_as('guest_i');
select is(public.get_group_order(tests.grp()) ->> 'status', 'declined', 'Ines is told so');
select is(public.ask_to_join_group(tests.grp()) ->> 'error', 'too_soon', 'she can ask again, after a minute');
select tests.as_postgres();
update private.group_members set asked_at = now() - interval '61 seconds' where id = tests.member('guest_i');
select tests.authenticate_as('guest_i');
select is(public.ask_to_join_group(tests.grp()) ->> 'status', 'asking', 'and asks again');
select tests.authenticate_as('guest_g');
select is(
  (select count(*)::int from jsonb_array_elements(
    public.answer_join_request(tests.grp(), tests.member('guest_i'), true) #> '{group,members}') m
   where m ->> 'status' = 'in'),
  3, 'this time Gita lets her in'
);

-- ---------------------------------------------------------------------------------------------
-- The shared order
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.save_group_line(tests.grp(), tests.uid('line g'), '{"itemId": "x"}') $$,
  '22023', null, 'a line without its shape is a client bug'
);
select is(
  public.save_group_line(tests.grp(), tests.uid('line g'), tests.dish('full', 'cream')) ->> 'ok',
  'true', 'Gita adds a dish'
);
select tests.authenticate_as('guest_h');
select is(
  public.save_group_line(tests.grp(), tests.uid('line h'), tests.dish('half', 'tomato', 1, '  Nut allergy  ')) ->> 'ok',
  'true', 'Hari adds one with a note'
);
select is(
  public.save_group_line(tests.grp(), tests.uid('line all'), tests.dish('half', 'tomato'), true) ->> 'ok',
  'true', 'and one for everyone'
);
select is(
  public.save_group_line(tests.grp(), tests.uid('line g'), tests.dish('half', 'tomato')) ->> 'error',
  'not_yours', 'he cannot change Gita''s'
);
select is(public.remove_group_line(tests.grp(), tests.uid('line g')) ->> 'error', 'not_yours', 'nor take it out');
select is(
  (select l #>> '{line,notes}' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,lines}') l
   where l ->> 'id' = tests.uid('line h')::text),
  'Nut allergy', 'he reads his own note, trimmed'
);
select is((public.set_group_ready(tests.grp(), true) ->> 'ok'), 'true', 'he is ready');

select tests.authenticate_as('guest_g');
select tests.say('cart', public.get_group_order(tests.grp()));
select is(
  (select l - 'id' - 'member_id' from jsonb_array_elements((select answer #> '{group,lines}' from said where name = 'cart')) l
   where l ->> 'id' = tests.uid('line h')::text),
  jsonb_build_object('for_everyone', false, 'has_note', true, 'line', tests.dish('half', 'tomato')),
  'the others see his dish, and that there is a note, not what it says'
);
select is(
  (select m ->> 'ready' from jsonb_array_elements((select answer #> '{group,members}' from said where name = 'cart')) m
   where m ->> 'first_name' = 'Hari'),
  'true', 'and that he is ready'
);

-- Nudging.
select is(public.nudge_group(tests.grp()) ->> 'ok', 'true', 'Gita nudges those who are not');
select tests.as_postgres();
select is(
  (select payload -> 'member_ids' from realtime.messages
   where topic = 'group:' || tests.grp() and event = 'nudge'),
  jsonb_build_array(tests.member('guest_i')), 'which is Ines: not Hari, who is ready, nor Gita herself'
);
select tests.authenticate_as('guest_g');
select is(public.nudge_group(tests.grp()) ->> 'error', 'too_soon', 'not more than every 30 seconds');
select tests.authenticate_as('guest_h');
select is(public.nudge_group(tests.grp()) ->> 'error', 'not_host', 'and only the host');

select is(
  public.save_group_line(tests.grp(), tests.uid('line h'), tests.dish('full', 'tomato', 1, 'Nut allergy')) ->> 'ok',
  'true', 'Hari changes his dish'
);
select is(
  (select m ->> 'ready' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,members}') m
   where m ->> 'first_name' = 'Hari'),
  'false', 'so he is choosing again'
);
select is(
  (select count(*)::int from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,lines}')),
  3, 'and it is the same line'
);

-- Fifty dishes at most, as any order.
select tests.as_postgres();
insert into private.group_lines (group_id, id, member_id, line)
select tests.grp(), tests.uid('filler ' || n), tests.member('guest_i'), tests.dish('half', 'tomato')
from generate_series(1, 47) n;
select tests.authenticate_as('guest_h');
select is(
  public.save_group_line(tests.grp(), tests.uid('line 51'), tests.dish('half', 'tomato')) ->> 'error',
  'too_many_lines', 'the 51st dish does not fit'
);
select tests.as_postgres();
delete from private.group_lines where id in (select tests.uid('filler ' || n) from generate_series(1, 47) n);

-- ---------------------------------------------------------------------------------------------
-- Checking and sending
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_h');
select is(public.lock_group_order(tests.grp()) ->> 'error', 'not_host', 'only the host checks the order');
select is(
  public.send_group_order(tests.grp(), 1, tests.uid('send 1')) ->> 'error', 'not_host', 'and sends it'
);

select tests.authenticate_as('guest_g');
select tests.say('check', public.lock_group_order(tests.grp()));
select is(tests.said('check', '{group,status}'), 'locked', 'Gita checks the order, which locks it');
select ok(
  (tests.said('check', '{group,locked_until}'))::timestamptz = now() + interval '3 minutes',
  'for three minutes'
);
select is(tests.said('check', '{check,subtotal_cents}'), '5000', 'with the server''s prices: 2000 + 1800 + 1200');
select is(
  (select l ->> 'line_total_cents' from jsonb_array_elements((select answer #> '{check,lines}' from said where name = 'check')) l
   where l ->> 'line_id' = tests.uid('line g')::text),
  '2000', 'on every line'
);
select is(tests.said('check', '{check,issues}'), '[]', 'and no problems');
select is(
  (select l #>> '{line,notes}' from jsonb_array_elements((select answer #> '{group,lines}' from said where name = 'check')) l
   where l ->> 'id' = tests.uid('line h')::text),
  'Nut allergy', 'while checking she reads the notes'
);

select tests.authenticate_as('guest_h');
select is(
  public.save_group_line(tests.grp(), tests.uid('line late'), tests.dish('half', 'tomato')) ->> 'error',
  'locked', 'nobody adds a dish meanwhile'
);
select is(public.remove_group_line(tests.grp(), tests.uid('line h')) ->> 'error', 'locked', 'or takes one out');

select tests.authenticate_as('guest_g');
select is(public.unlock_group_order(tests.grp()) #>> '{group,status}', 'open', 'Gita goes back');
select tests.authenticate_as('guest_h');
select is(
  public.save_group_line(tests.grp(), tests.uid('line late'), tests.dish('half', 'tomato')) ->> 'ok',
  'true', 'and Hari adds one more'
);
select tests.authenticate_as('guest_g');
select is(
  public.send_group_order(tests.grp(), (tests.said('check', '{group,cart_version}'))::int, tests.uid('send 1')) ->> 'error',
  'changed', 'what she checked before is not what is there now'
);
select tests.say('check', public.lock_group_order(tests.grp()));
select is(
  public.remove_group_line(tests.grp(), tests.uid('line late')) ->> 'ok', 'true',
  'the host takes any dish out, also while checking'
);

-- A dish that sold out meanwhile.
select tests.as_postgres();
update public.menu_items set sold_out_until = now() + interval '1 hour' where id = tests.uid('item_a_published');
select tests.authenticate_as('guest_g');
select tests.say('check', public.lock_group_order(tests.grp()));
select is(
  (select string_agg(distinct i ->> 'code', ',') || ' ' || count(i ->> 'line_id')
   from jsonb_array_elements((select answer #> '{check,issues}' from said where name = 'check')) i),
  'item_sold_out 3', 'every problem names its line'
);
select is(
  (select answer ->> 'error' || ' ' || jsonb_array_length(answer -> 'issues') from tests.say('refused',
    public.send_group_order(tests.grp(), (tests.said('check', '{group,cart_version}'))::int, tests.uid('send 1'))) answer),
  'issues 3', 'and it cannot be sent'
);
select tests.as_postgres();
update public.menu_items set sold_out_until = null where id = tests.uid('item_a_published');

select tests.authenticate_as('guest_g');
select tests.say('sent', public.send_group_order(
  tests.grp(), (tests.said('check', '{group,cart_version}'))::int, tests.uid('send 1'), '  We share plates  '
));
select is(tests.said('sent', '{ok}'), 'true', 'the round goes to the kitchen');
select is(tests.said('sent', '{order,subtotal_cents}'), '5000', 'as one order');
select is(tests.said('sent', '{order,table_label}'), '12', 'for the table');
select is(tests.said('sent', '{order,group,round}'), '1', 'the first round');
select is(tests.said('sent', '{order,group,my_cents}'), '2400', 'Gita had 2000, and 400 of the dish for everyone');
select is(tests.said('sent', '{group,lines}'), '[]', 'the next round starts empty');
select is(tests.said('sent', '{group,status}'), 'open', 'and open');
select is(
  public.send_group_order(tests.grp(), 1, tests.uid('send 1')) #>> '{order,id}', tests.said('sent', '{order,id}'),
  'sending twice makes one order'
);
select is(
  public.send_group_order(tests.grp(), (tests.said('sent', '{group,cart_version}'))::int, tests.uid('send 2')) ->> 'error',
  'nothing_to_send', 'an empty round is not sent'
);
select is(public.lock_group_order(tests.grp()) ->> 'error', 'nothing_to_send', 'or checked');
select is(
  public.save_group_line(tests.grp(), tests.uid('line g'), tests.dish('full', 'cream')) ->> 'error',
  'already_sent', 'a late retry does not order the dish again'
);
select is(public.remove_group_line(tests.grp(), tests.uid('line g')) ->> 'error', 'already_sent',
  'nor does taking it out bring it back');
select throws_ok(
  $$ select public.send_group_order(tests.grp(), 1, null) $$, '22023', null, 'sending needs its request id'
);

-- ---------------------------------------------------------------------------------------------
-- Who reads the round
-- ---------------------------------------------------------------------------------------------

select is(
  (select string_agg(coalesce(i ->> 'notes', '-') || ' ' || (i ->> 'has_note'), ', ' order by n)
   from jsonb_array_elements(public.get_my_order((tests.said('sent', '{order,id}'))::uuid) -> 'items')
     with ordinality e (i, n)),
  '- false, - true, - false', 'once sent, even the host does not read Hari''s note'
);
select is(public.get_my_order((tests.said('sent', '{order,id}'))::uuid) ->> 'notes', 'We share plates',
  'but her own for the kitchen');
select is(
  (select count(*)::int from public.order_items where order_id = (tests.said('sent', '{order,id}'))::uuid),
  0, 'not from the table either'
);
select tests.authenticate_as('guest_h');
select tests.say('his', public.get_my_order((tests.said('sent', '{order,id}'))::uuid));
select is(tests.said('his', '{items,1,notes}'), 'Nut allergy', 'Hari reads his own');
select is(tests.said('his', '{notes}'), null, 'not the host''s');
select is(tests.said('his', '{group,host}'), tests.member('guest_g')::text, 'who the host is');
select is(tests.said('his', '{group,my_cents}'), '2200', 'and what he had: 1800 and 400');
select is(
  (select o #>> '{restaurant,slug}' from jsonb_array_elements(public.get_my_orders()) o
   where o ->> 'id' = tests.said('sent', '{order,id}')),
  'test-a', 'the round is among his orders'
);
select ok(private.can_join_topic('order:' || tests.said('sent', '{order,id}')), 'and he follows it live');
select ok(private.can_join_topic('group:' || tests.grp()), 'as he does the group');
select tests.authenticate_as('guest_j');
select is(public.get_my_order((tests.said('sent', '{order,id}'))::uuid), null, 'Jon, who is not there, reads no order');
select is(public.get_my_orders(), '[]'::jsonb, 'has none');
select ok(not private.can_join_topic('order:' || tests.said('sent', '{order,id}')), 'follows no order');
select ok(not private.can_join_topic('group:' || tests.grp()), 'and no group');
select tests.authenticate_as('owner_b');
select is(
  (select count(*)::int from public.orders where id = (tests.said('sent', '{order,id}'))::uuid),
  0, 'another restaurant sees nothing of it'
);

-- The Orders screen reads all of it.
select tests.as_postgres();
update public.devices set auth_user_id = tests.uid('anon_x') where id = tests.uid('device_a');
select tests.authenticate_as_anonymous('anon_x');
select tests.say('board', public.get_orders_board());
select is(
  (select string_agg(m ->> 'first_name' || ': ' || coalesce(i ->> 'notes', '-'), ', ' order by n)
   from jsonb_array_elements((select answer -> 'active' from said where name = 'board')) o
   cross join jsonb_array_elements(o -> 'items') with ordinality e (i, n)
   join jsonb_array_elements(o #> '{group,members}') m on m ->> 'id' = i ->> 'member_id'
   where o ->> 'id' = tests.said('sent', '{order,id}')),
  'Gita: -, Hari: Nut allergy, Hari: -', 'the kitchen sees a name on each dish, and the notes'
);

-- ---------------------------------------------------------------------------------------------
-- What goes out live
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
-- realtime.send adds an id of its own to every message.
select is(
  (select array_agg(distinct k order by k) from realtime.messages m, jsonb_object_keys(m.payload) k
   where m.topic = 'group:' || tests.grp() and m.event = 'changed' and k <> 'id'),
  array['kind', 'version'], 'a change says only that there is one'
);
select is(
  (select max((m.payload ->> 'version')::int) from realtime.messages m where m.topic = 'group:' || tests.grp()),
  (select version from private.group_orders where id = tests.grp()), 'with the version the group has'
);
select is(
  (select count(*)::int from realtime.messages m where m.topic = 'group:' || tests.grp() and not m.private),
  0, 'on a private channel'
);

-- ---------------------------------------------------------------------------------------------
-- A second round: Jon comes for dessert, Hari has left
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_j');
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'status', 'in', 'Jon joins');
select is(
  public.get_my_order((tests.said('sent', '{order,id}'))::uuid) #>> '{group,my_cents}', null,
  'he sees the first round, and that none of it is his'
);
select is(public.get_my_orders(), '[]'::jsonb, 'so it is not among his orders');
select tests.authenticate_as('guest_h');
select public.save_group_line(tests.grp(), tests.uid('line h2'), tests.dish('half', 'tomato'));
select is(
  public.leave_group_order(tests.grp()),
  jsonb_build_object('ok', true, 'group_id', tests.grp(), 'status', 'left', 'group', null)
    || tests.place(),
  'Hari leaves'
);
select is(public.get_my_group_order(), null, 'he is in no group');
select ok(public.get_my_order((tests.said('sent', '{order,id}'))::uuid) is not null, 'but keeps the order he was part of');
select tests.authenticate_as('guest_g');
select is(public.get_group_order(tests.grp()) #> '{group,lines}', '[]'::jsonb, 'the dish he had not sent went with him');
select is(
  (select m ->> 'status' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,members}') m
   where m ->> 'first_name' = 'Hari'),
  'left', 'his name stays with what he had'
);

select is(tests.parts(tests.host_view()), 'Gita 2400, Hari 2200, Ines 400, Jon 0',
  'everyone owes their own: Ines only her part of the dish for everyone, Jon nothing');
select public.save_group_line(tests.grp(), tests.uid('line cake'), tests.dish('full', 'cream'), true);
select tests.say('check', public.lock_group_order(tests.grp()));
select tests.say('sent 2', public.send_group_order(
  tests.grp(), (tests.said('check', '{group,cart_version}'))::int, tests.uid('send 2')
));
select is(tests.said('sent 2', '{order,group,round}'), '2', 'the second round');
select is(tests.parts(tests.host_view()), 'Gita 3067, Hari 2200, Ines 1067, Jon 666',
  '2000 for everyone who was there: cents left over go to who came first');

-- ---------------------------------------------------------------------------------------------
-- Splitting
-- ---------------------------------------------------------------------------------------------

select throws_ok($$ select public.set_group_split(tests.grp(), 'thirds') $$, '22023', null, 'three ways to split');
select is(tests.parts(public.set_group_split(tests.grp(), 'host') -> 'group'),
  'Gita 7000, Hari 0, Ines 0, Jon 0', 'the host pays all');
select is(tests.parts(public.set_group_split(tests.grp(), 'even') -> 'group'),
  'Gita 1750, Hari 1750, Ines 1750, Jon 1750', 'or evenly, with Hari, who had something before he left');
select is(tests.parts(public.set_group_split(tests.grp(), 'even', 9001) -> 'group'),
  'Gita 2251, Hari 2250, Ines 2250, Jon 2250', 'the paper bill''s total, to the cent');
select is(tests.parts(public.set_group_split(tests.grp(), 'own', 9001) -> 'group'),
  'Gita 3944, Hari 2829, Ines 1372, Jon 856', 'each their own, with their part of tax and tip');
select is(tests.parts(public.set_group_split(tests.grp(), 'own', 100) -> 'group'),
  'Gita 44, Hari 32, Ines 15, Jon 9', 'also when rewards took most of it off');
select is(public.set_group_split(tests.grp(), 'own', 0) ->> 'error', 'invalid_amount', 'not nothing');
select is(public.set_group_split(tests.grp(), 'own', -5) ->> 'error', 'invalid_amount', 'nor less');
select is(public.set_group_split(tests.grp(), 'own', 500001) ->> 'error', 'invalid_amount', 'nor over $5,000');
select tests.authenticate_as('guest_i');
select is(public.set_group_split(tests.grp(), 'even') ->> 'error', 'not_host', 'only the host decides');

select tests.as_postgres();
update private.group_members set paid_cents = 15 where id = tests.member('guest_i');
select tests.authenticate_as('guest_g');
select is(public.set_group_split(tests.grp(), 'even', 100) ->> 'error', 'someone_paid',
  'once someone has paid, the way of splitting stays');
select is(public.set_group_split(tests.grp(), 'own', 8000) ->> 'ok', 'true', 'but the total can still be typed');
select is(
  (select p ->> 'paid_cents' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,bill,parts}') p
   where p ->> 'member_id' = tests.member('guest_i')::text),
  '15', 'next to what was paid'
);

-- For any number of people and any total, the parts add up.
select tests.as_postgres();
create function tests.parts_add_up(p_total int, p_split text)
returns boolean
language plpgsql
as $$
begin
  update private.group_orders set bill_total_cents = p_total, split = p_split where id = tests.grp();
  return (select sum(cents) = p_total and min(cents) >= 0 from private.group_bill_parts(tests.grp()));
end;
$$;
select is(
  (select count(*)::int from generate_series(1, 300) t cross join unnest(array['host', 'even', 'own']) w
   where not tests.parts_add_up(t * 17, w)),
  0, 'whatever the total and the split, the parts add up to it'
);
update private.group_orders set bill_total_cents = 8000, split = 'own' where id = tests.grp();

-- ---------------------------------------------------------------------------------------------
-- A cancelled round
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select is(
  public.set_order_status((tests.said('sent 2', '{order,id}'))::uuid, 'new', 'cancelled', 'Out of cake') ->> 'ok',
  'true', 'the kitchen cancels the second round'
);
select is(tests.parts(tests.host_view()), 'Gita 2400, Hari 2200, Ines 400, Jon 0', 'which is off the bill');
select is(tests.host_view() #>> '{bill,total_cents}', null, 'and the typed total with it');

-- ---------------------------------------------------------------------------------------------
-- Notifications: everyone who is still there, and one phone rings
-- ---------------------------------------------------------------------------------------------

select public.set_order_status((tests.said('sent', '{order,id}'))::uuid, 'new', 'accepted');
select public.set_order_status((tests.said('sent', '{order,id}'))::uuid, 'accepted', 'preparing');
select public.set_order_status((tests.said('sent', '{order,id}'))::uuid, 'preparing', 'ready');
select tests.as_postgres();
insert into public.push_tokens (user_id, expo_push_token, platform) values
  (tests.uid('guest_i'), 'ExponentPushToken[guest-i-token]', 'android'),
  (tests.uid('guest_j'), 'ExponentPushToken[guest-j-token]', 'android');
select tests.as_service();
select is(
  (select string_agg(p ->> 'token' || ' ' || (p ->> 'pager'), ', ' order by p ->> 'token')
   from jsonb_array_elements(public.begin_order_alert((tests.said('sent', '{order,id}'))::uuid, 'ready') -> 'phones') p),
  'ExponentPushToken[guest-g-token] true, ExponentPushToken[guest-i-token] false',
  'Gita''s phone rings and Ines is told; not Hari, who left, nor Jon, who came later'
);

-- ---------------------------------------------------------------------------------------------
-- Points: each for what they had
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select is(
  public.set_order_status((tests.said('sent', '{order,id}'))::uuid, 'ready', 'served') ->> 'ok', 'true',
  'the first round is served'
);
select tests.as_postgres();
select is(
  (select string_agg(g.first_name || ' ' || l.delta, ', ' order by g.first_name)
   from public.points_ledger l join public.guests g on g.id = l.guest_id
   where l.order_id = (tests.said('sent', '{order,id}'))::uuid),
  'Gita 240, Hari 220, Ines 40', 'everyone earns for their own part, whoever pays'
);
select is(
  (select count(*)::int from public.guest_restaurants
   where guest_id = tests.uid('guest_i') and restaurant_id = tests.uid('rest_a') and visit_count = 1),
  1, 'and it is Ines''s first visit'
);
select is(
  (select count(*)::int from public.guest_restaurants where guest_id = tests.uid('guest_j')),
  0, 'not Jon''s, who had nothing of it'
);
select is(
  (select string_agg(g.first_name, ', ' order by g.first_name)
   from public.rewards rw join public.guests g on g.id = rw.guest_id
   where rw.order_id = (tests.said('sent', '{order,id}'))::uuid),
  'Ines', 'who gets the welcome gift for it: Gita and Hari had theirs before'
);
select is(
  (select count(*)::int from public.points_ledger where order_id = (tests.said('sent 2', '{order,id}'))::uuid),
  0, 'a cancelled round earns nothing'
);

-- A bill typed at the counter: for one guest, or for the table.
select tests.as_postgres();
insert into private.account_codes (guest_id, code)
select tests.uid(v.guest), v.code
from (values ('guest_g', 'GGGG2222'), ('guest_h', 'HHHH2222'), ('guest_j', 'JJJJ2222')) v (guest, code)
on conflict (guest_id) do update set code = excluded.code;
insert into private.staff_unlocks (device_id, staff_id, expires_at)
values (tests.uid('device_a'), tests.uid('staff_a'), now() + interval '5 minutes');
-- What the world's own order of Gita's would take off.
insert into private.bill_orders (order_id, guest_id, bill_id)
select tests.uid('order_g_a'), tests.uid('guest_g'), b.id from public.bills b where b.request_id = tests.uid('request_g_a');
select tests.authenticate_as_anonymous('anon_x');
select is(
  (select array[f ->> 'order_cents', f ->> 'table_order_cents'] from public.find_guest('GGGG2222') f),
  array['2400', '5000'], 'the counter sees what Gita had, and what her table had'
);
select is(
  (select array[f ->> 'order_cents', f ->> 'table_order_cents'] from public.find_guest('JJJJ2222') f),
  array['0', '5000'], 'also for someone who pays and had nothing'
);
select is(
  public.add_bill('GGGG2222', 5000, tests.uid('bill table'), false, true) ->> 'error', 'no_points',
  'a host who pays what the table ordered does not earn their friends'' points again'
);
select is(
  public.add_bill('GGGG2222', 6000, tests.uid('bill table'), false, true) #>> '{bill,points}', '100',
  'only for what was not ordered with Abar'
);
select is(
  public.find_guest('HHHH2222') ->> 'order_cents', '0', 'and nothing comes off twice'
);
select tests.as_postgres();
select is(
  (select count(*)::int from private.bill_orders b where b.order_id = (tests.said('sent', '{order,id}'))::uuid),
  3, 'the bill covers the three who had something'
);

-- ---------------------------------------------------------------------------------------------
-- Taking someone out, handing over, ending
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_j');
select is(public.remove_group_member(tests.grp(), tests.member('guest_i')) ->> 'error', 'not_host',
  'only the host takes someone out');
select public.save_group_line(tests.grp(), tests.uid('line j'), tests.dish('half', 'tomato'));
select tests.authenticate_as('guest_g');
select is(public.remove_group_member(tests.grp(), tests.member('guest_g')) ->> 'error', 'member_not_found',
  'not themself');
select is(public.remove_group_member(tests.grp(), tests.member('guest_j')) #> '{group,lines}', '[]'::jsonb,
  'Gita takes Jon out, with the dish he was choosing');
select tests.authenticate_as('guest_j');
select is(
  public.get_group_order(tests.grp()),
  jsonb_build_object('ok', true, 'group_id', tests.grp(), 'status', 'removed', 'group', null)
    || tests.place(),
  'he reads nothing of the group any more'
);
select ok(not private.can_join_topic('group:' || tests.grp()), 'nor hears of it');
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'error', 'removed',
  'the link does not bring him back');
select is(public.ask_to_join_group(tests.grp()) ->> 'status', 'asking', 'he can ask');
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'error', 'removed',
  'which does not make the link work');

-- He starts his own group while he waits: the host cannot pull him out of it.
select is(
  public.start_group_order('test-a', tests.uid('table_a2'), tests.uid('start j')) ->> 'ok', 'true',
  'Jon starts his own'
);
select tests.authenticate_as('guest_g');
select is(public.answer_join_request(tests.grp(), tests.member('guest_j'), true) ->> 'error', 'in_another_group',
  'so Gita is told he went elsewhere');
select tests.authenticate_as('guest_j');
select is(public.get_group_order(tests.grp()) ->> 'status', 'left', 'and his question is gone');

select tests.authenticate_as('guest_g');
select is(public.hand_over_group(tests.grp(), tests.member('guest_h')) ->> 'error', 'member_not_found',
  'who left cannot be the host');
select is(
  public.hand_over_group(tests.grp(), tests.member('guest_i')) #>> '{group,host}', tests.member('guest_i')::text,
  'Gita makes Ines the host'
);
select is(public.close_group_order(tests.grp()) ->> 'error', 'not_host', 'and decides nothing any more');
select is(public.leave_group_order(tests.grp()) ->> 'status', 'left', 'she leaves');
select tests.authenticate_as('guest_i');
select ok(public.get_group_order(tests.grp()) #>> '{group,code}' is not null, 'the host has the link');
select public.save_group_line(tests.grp(), tests.uid('line i2'), tests.dish('half', 'tomato'));
select is(public.close_group_order(tests.grp()) #>> '{group,status}', 'closed', 'Ines ends the group');
select is(public.close_group_order(tests.grp()) ->> 'ok', 'true', 'ending it twice is fine');
select is(
  public.save_group_line(tests.grp(), tests.uid('line i3'), tests.dish('half', 'tomato')) ->> 'error',
  'closed', 'nothing more is ordered'
);
select is(public.get_group_order(tests.grp()) #>> '{group,bill,subtotal_cents}', '5000', 'the bill can still be read');
select tests.authenticate_as('guest_h');
select is(public.join_group_order(tests.said('group', '{group,code}')) ->> 'error', 'closed', 'the link is dead');

-- A host who leaves is followed by who came first; the last one ends it; four quiet hours do too.
select tests.say('group', public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start h')));
select tests.authenticate_as('guest_i');
select public.join_group_order(tests.said('group', '{group,code}'));
select tests.authenticate_as('guest_g');
select public.join_group_order(tests.said('group', '{group,code}'));
select tests.authenticate_as('guest_h');
select public.leave_group_order(tests.grp());
select is(tests.host_view() ->> 'me', tests.member('guest_i')::text, 'Ines came first, so she is the host');
select tests.as_postgres();
update private.group_orders set last_change_at = now() - interval '4 hours' where id = tests.grp();
select tests.authenticate_as('guest_g');
select is(public.set_group_ready(tests.grp(), true) ->> 'error', 'closed', 'after four quiet hours the group has ended');
select is(public.get_my_group_order(), null, 'nobody is in it');
select is(
  public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start g2')) ->> 'ok', 'true',
  'and Gita starts a new one'
);

select * from finish();
rollback;
