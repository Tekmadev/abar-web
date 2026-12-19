-- Groups on the Orders screen: each table's bill on the board, ticking who has paid, closing a
-- group, and who may do any of it.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(46);

-- ---------------------------------------------------------------------------------------------
-- Gita (host) and Hari at table 12 of A; a tablet is A's screen, another one B's
-- ---------------------------------------------------------------------------------------------

update public.guests set email = 'gita@example.test' where id = tests.uid('guest_g');
update public.guests set email = 'hari@example.test' where id = tests.uid('guest_h');
update public.menu_sections set availability_id = null where id = tests.uid('section_a_published');

insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
select tests.uid(t), 'authenticated', 'authenticated', true, '{"provider":"anonymous"}', '{}',
  now(), now()
from unnest(array['screen_a', 'screen_b']) t;
insert into public.devices (id, restaurant_id, label, auth_user_id) values
  (tests.uid('screen_a'), tests.uid('rest_a'), 'Kitchen', tests.uid('screen_a')),
  (tests.uid('screen_b'), tests.uid('rest_b'), 'Bar', tests.uid('screen_b'));

-- CartLineInput: the spaghetti at A with tomato, half or full (1200, 1800).
create function tests.dish(p_size text, p_notes text default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'itemId', tests.uid('item_a_published'),
    'variantId', tests.uid('variant_a_published_' || p_size),
    'optionIds', jsonb_build_array(tests.uid('option_a_tomato')),
    'quantity', 1,
    'notes', p_notes
  )
$$;
create temporary table said (name text primary key, answer jsonb);
grant select, insert, update, delete on said to authenticated;
create function tests.say(p_name text, p_answer jsonb)
returns jsonb
language sql
as $$
  insert into said values (p_name, p_answer)
  on conflict (name) do update set answer = excluded.answer
  returning answer
$$;
create function tests.grp()
returns uuid
language sql
stable
as $$ select (answer ->> 'group_id')::uuid from said where name = 'group' $$;
create function tests.member(p_guest text)
returns uuid
language sql
stable
security definer
as $$
  select m.id from private.group_members m
  where m.group_id = tests.grp() and m.guest_id = tests.uid(p_guest)
$$;
-- "Gita 1800 paid 0, Hari 1200 paid 0" for a group as the board gives it.
create function tests.bill(p_group jsonb)
returns text
language sql
stable
as $$
  select string_agg(
    format('%s %s paid %s', m ->> 'first_name', p ->> 'cents', p ->> 'paid_cents'), ', '
    order by (m ->> 'seat')::int
  )
  from jsonb_array_elements(p_group #> '{bill,parts}') p
  join jsonb_array_elements(p_group -> 'members') m on m ->> 'id' = p ->> 'member_id'
$$;
-- Sends what the group chose, as its host.
create function tests.send_round(p_request text)
returns jsonb
language sql
as $$
  select public.send_group_order(
    tests.grp(), (public.lock_group_order(tests.grp()) #>> '{group,cart_version}')::int,
    tests.uid(p_request)
  )
$$;
-- How often the screens at A were told to read the board again, by event.
create function tests.told(p_event text)
returns int
language sql
stable
security definer
as $$
  select count(*)::int from realtime.messages m
  where m.topic = 'orders:' || tests.uid('rest_a') and m.event = p_event
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select tests.authenticate_as('guest_g');
select tests.say('group', public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start')));
select public.save_group_line(tests.grp(), tests.uid('line g'), tests.dish('full'));
select tests.authenticate_as('guest_h');
select public.join_group_order((select answer #>> '{group,code}' from said where name = 'group'));
select public.save_group_line(tests.grp(), tests.uid('line h'), tests.dish('half', 'Nut allergy'));

-- ---------------------------------------------------------------------------------------------
-- The board
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('screen_a');
select is(public.get_orders_board() -> 'groups', '[]'::jsonb, 'a table that is still choosing is not on the board');
select is(
  public.close_group_from_screen(tests.grp()), '{"ok": false, "error": "not_found"}'::jsonb,
  'nor can the screen end it'
);
select is(tests.told('group'), 0, 'and choosing tells the screen nothing');

select tests.authenticate_as('guest_g');
select is(tests.send_round('send 1') ->> 'ok', 'true', 'Gita sends the first round');

select tests.authenticate_as_anonymous('screen_a');
select tests.say('board', public.get_orders_board());
select is(
  (select jsonb_array_length(answer -> 'groups') from said where name = 'board'), 1,
  'now the group is on the board'
);
select is(
  (select array_agg(k order by k) from said, jsonb_object_keys(answer #> '{groups,0}') k where name = 'board'),
  array['bill', 'host', 'id', 'members', 'rounds', 'started_at', 'status', 'table_label'],
  'with its table, people, rounds and bill: not the link''s code, nor the dishes being chosen'
);
select is(
  (select answer #>> '{groups,0,table_label}' from said where name = 'board'), '12', 'at table 12'
);
select is(
  (select tests.bill(answer #> '{groups,0}') from said where name = 'board'),
  'Gita 1800 paid 0, Hari 1200 paid 0', 'everyone their own, and nobody has paid'
);
select is(
  (select string_agg(m ->> 'first_name', ', ' order by (m ->> 'seat')::int)
   from said, jsonb_array_elements(answer -> 'active') o,
     jsonb_array_elements(o #> '{group,members}') m
   where name = 'board' and o ->> 'table_label' = '12' and o -> 'group' <> 'null'),
  'Gita, Hari', 'the round names who was there'
);
select tests.authenticate_as_anonymous('screen_b');
select is(public.get_orders_board() -> 'groups', '[]'::jsonb, 'another restaurant''s screen does not see it');

-- Someone who asks to join is the host's business.
select tests.authenticate_as('guest_g');
select is(
  (select count(*)::int from jsonb_array_elements((select answer #> '{groups,0,members}' from said where name = 'board')) m
   where m ->> 'status' <> 'in'),
  0, 'only those who are in, or had something'
);

-- ---------------------------------------------------------------------------------------------
-- Who may tick and close
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$ select public.set_group_member_paid(tests.grp(), tests.uid('guest_g'), 1800) $$,
  '42501', null, 'a visitor without a session cannot tick anyone'
);
select throws_ok(
  $$ select public.close_group_from_screen(tests.grp()) $$, '42501', null, 'nor close a group'
);
select tests.authenticate_as('guest_g');
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_g'), 1800),
  '{"ok": false, "error": "not_found"}'::jsonb, 'a guest cannot say that they paid, the host neither'
);
select is(public.close_group_from_screen(tests.grp()) ->> 'error', 'not_found', 'nor close it as staff');
select tests.authenticate_as_anonymous('screen_b');
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_g'), 1800) ->> 'error', 'not_found',
  'another restaurant''s screen cannot either'
);
select is(public.close_group_from_screen(tests.grp()) ->> 'error', 'not_found', 'nor close it');
select tests.authenticate_as('owner_b');
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_g'), 1800) ->> 'error', 'not_found',
  'nor another restaurant''s owner'
);

-- ---------------------------------------------------------------------------------------------
-- Ticking
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('screen_a');
select is(
  tests.bill(public.set_group_member_paid(tests.grp(), tests.member('guest_h'), 1200) -> 'group'),
  'Gita 1800 paid 0, Hari 1200 paid 1200', 'the screen ticks Hari''s part'
);
select is(tests.told('group'), 1, 'and the other screens hear of it');
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_h'), 1200) ->> 'ok', 'true',
  'ticking twice changes nothing'
);
select is(tests.told('group'), 1, 'and tells nobody');
select is(
  tests.bill(public.set_group_member_paid(tests.grp(), tests.member('guest_h'), null) -> 'group'),
  'Gita 1800 paid 0, Hari 1200 paid 0', 'a tick can be taken back'
);
select is(
  public.set_group_member_paid(tests.grp(), tests.uid('nobody'), 1200) ->> 'error', 'member_not_found',
  'only for someone on the bill'
);
select throws_ok(
  $$ select public.set_group_member_paid(tests.grp(), tests.member('guest_h'), 0) $$,
  '22023', null, 'nothing is not a payment'
);
select tests.authenticate_as('manager_a');
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_h'), 1200) ->> 'ok', 'true',
  'a manager can tick too'
);
select tests.authenticate_as('guest_h');
select is(
  (select p ->> 'paid_cents' from jsonb_array_elements(public.get_group_order(tests.grp()) #> '{group,bill,parts}') p
   where p ->> 'member_id' = tests.member('guest_h')::text),
  '1200', 'Hari sees it on his phone'
);

-- The host types the paper bill's total, so the part on the screen is an old one.
select tests.authenticate_as('guest_g');
select is(public.set_group_split(tests.grp(), 'own', 6000) ->> 'ok', 'true', 'the bill comes, with tax and tip');
select is(tests.told('group'), 4, 'which the screens hear of');
select tests.authenticate_as_anonymous('screen_a');
select tests.say('old part', public.set_group_member_paid(tests.grp(), tests.member('guest_g'), 1800));
select is((select answer ->> 'error' from said where name = 'old part'), 'changed', 'a part that grew is not ticked unseen');
select is(
  (select tests.bill(answer -> 'group') from said where name = 'old part'),
  'Gita 3600 paid 0, Hari 2400 paid 1200', 'the answer shows it as it is, and what Hari still owes'
);

-- ---------------------------------------------------------------------------------------------
-- Off the board
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(public.close_group_order(tests.grp()) ->> 'ok', 'true', 'the host ends the group');
select tests.authenticate_as_anonymous('screen_a');
select is(
  public.get_orders_board() #>> '{groups,0,status}', 'closed', 'its bill stays on the board, as ended'
);
select is(
  tests.bill(public.set_group_member_paid(tests.grp(), tests.member('guest_g'), 3600) -> 'group'),
  'Gita 3600 paid 3600, Hari 2400 paid 1200', 'and can still be ticked'
);
select is(public.close_group_from_screen(tests.grp()), '{"ok": true}'::jsonb, 'staff close it');
select is(public.get_orders_board() -> 'groups', '[]'::jsonb, 'and it leaves the board');
select is(
  (select count(*)::int from jsonb_array_elements(public.get_orders_board() -> 'active') o
   where o #>> '{group,id}' = tests.grp()::text),
  1, 'the round the kitchen has stays'
);
select is(
  public.set_group_member_paid(tests.grp(), tests.member('guest_g'), null) ->> 'error', 'not_found',
  'nothing is ticked after that'
);

-- Staff end a group themselves, with dishes still being chosen.
select tests.authenticate_as('guest_g');
select tests.say('group', public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start 2')));
select public.save_group_line(tests.grp(), tests.uid('line g2'), tests.dish('full'));
select tests.send_round('send 2');
select public.save_group_line(tests.grp(), tests.uid('line g3'), tests.dish('half'));
select tests.authenticate_as('owner_a');
select is(public.close_group_from_screen(tests.grp()), '{"ok": true}'::jsonb, 'the owner closes a group that is open');
select tests.authenticate_as('guest_g');
select is(public.get_group_order(tests.grp()) #>> '{group,status}', 'closed', 'it has ended on Gita''s phone');
select is(public.get_my_group_order(), null, 'and she can start another');

-- A group whose only round was cancelled owes nothing.
select tests.say('group', public.start_group_order('test-a', tests.uid('table_a'), tests.uid('start 3')));
select public.save_group_line(tests.grp(), tests.uid('line g4'), tests.dish('full'));
select tests.say('sent 3', tests.send_round('send 3'));
select tests.authenticate_as_anonymous('screen_a');
select is(jsonb_array_length(public.get_orders_board() -> 'groups'), 1, 'a third group is on the board');
select public.set_order_status(
  (select (answer #>> '{order,id}')::uuid from said where name = 'sent 3'), 'new', 'cancelled', 'Out of it'
);
select is(public.get_orders_board() -> 'groups', '[]'::jsonb, 'until its only round is cancelled');

-- Nor does one that nothing has happened in for hours.
select tests.authenticate_as('guest_g');
select public.save_group_line(tests.grp(), tests.uid('line g5'), tests.dish('full'));
select is(tests.send_round('send 4') ->> 'ok', 'true', 'she orders again');
select tests.as_postgres();
update private.group_orders set last_change_at = now() - interval '4 hours' where id = tests.grp();
select tests.authenticate_as_anonymous('screen_a');
select is(public.get_orders_board() -> 'groups', '[]'::jsonb, 'a group that went quiet hours ago leaves by itself');
select is(public.close_group_from_screen(tests.grp()) ->> 'error', 'not_found', 'with nothing left to close');

select * from finish();
rollback;
