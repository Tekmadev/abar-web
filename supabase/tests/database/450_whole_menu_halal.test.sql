-- "Our whole menu is halal" (20270114090000_whole_menu_halal): who may say so, that it always names
-- who certified the food, what guests and the menu chat are told, and the dishes an owner is asked
-- to look at.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(39);

create function tests.halal(p_restaurant text)
returns jsonb
language sql
as $$ select public.get_restaurant_settings(tests.uid(p_restaurant)) -> 'halal' $$;
create function tests.said(p_slug text)
returns text
language sql
as $$ select p.halal_certified_by from public.get_restaurant_profile(p_slug) p $$;
-- The names in the log, and null for each time it was taken back.
create function tests.halal_log(p_restaurant text)
returns jsonb
language sql
security definer
as $$
  select coalesce(
    jsonb_agg(l.details -> 'certified_by' order by l.details ->> 'certified_by' nulls last), '[]'
  )
  from public.audit_log l
  where l.restaurant_id = tests.uid(p_restaurant) and l.action = 'restaurant.halal_changed'
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, '42501', null,
  'nobody says it without signing in'
);
select tests.as_service();
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, '42501', null,
  'nor does the service role'
);
select tests.authenticate_as('owner_b');
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, '42501', null,
  'nor another owner'
);
select tests.authenticate_as('guest_g');
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, '42501', null,
  'nor a guest'
);
select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, '42501', null,
  'nor a session without an account'
);
select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.restaurants set halal_certified_by = 'Example Halal Board'
    where id = tests.uid('rest_a')$$,
  '42501', null, 'and its owner only through the function, which keeps a record'
);

-- ---------------------------------------------------------------------------------------------
-- Nothing is said until someone says it
-- ---------------------------------------------------------------------------------------------

select is(
  tests.halal('rest_a'), '{"certified_by": null, "dishes_to_check": []}', 'at first it says nothing'
);
select tests.as_anon();
select is(tests.said('test-a'), null, 'and guests see nothing');
select is(
  public.get_published_menu('test-a') -> 'halal_certified_by', 'null', 'nor does the menu chat'
);

-- ---------------------------------------------------------------------------------------------
-- Saying it
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('manager_a');
select is(
  public.save_halal(tests.uid('rest_a'), ''), '{"ok": false, "error": "needs_certifier"}',
  'it takes a name'
);
select is(
  public.save_halal(tests.uid('rest_a'), E' \n\t ') ->> 'error', 'needs_certifier',
  'and spaces are none'
);
select is(
  public.save_halal(tests.uid('rest_a'), ' x ') ->> 'error', 'needs_certifier', 'nor is one letter'
);
select throws_ok(
  $$select public.save_halal(tests.uid('rest_a'), repeat('x', 81))$$, '22023', null,
  'a name is not longer than the badge has room for'
);
select is(tests.halal_log('rest_a'), '[]', 'none of that is in the log');
select is(
  public.save_halal(tests.uid('rest_a'), E'  Example \n Halal\tBoard ')
    -> 'settings' -> 'halal' ->> 'certified_by',
  'Example Halal Board', 'a manager says it, with the name on one line'
);
select is(tests.halal_log('rest_a'), '["Example Halal Board"]', 'the log keeps the name');
select is(
  (public.save_halal(tests.uid('rest_a'), 'Example Halal Board') -> 'ok'), 'true',
  'saying it again is fine'
);
select is(tests.halal_log('rest_a'), '["Example Halal Board"]', 'and nothing new');
select is(
  public.save_halal(tests.uid('rest_a'), repeat('é', 80)) -> 'settings' -> 'halal' ->> 'certified_by',
  repeat('é', 80), 'eighty letters fit, whatever the language'
);
select lives_ok(
  $$select public.save_halal(tests.uid('rest_a'), 'Example Halal Board')$$, 'the name can change'
);

select tests.as_anon();
select is(tests.said('test-a'), 'Example Halal Board', 'guests see who certified it');
select is(
  public.get_published_menu('test-a') ->> 'halal_certified_by', 'Example Halal Board',
  'and so does the menu chat'
);
select is(tests.said('test-b'), null, 'another restaurant says nothing');

select tests.as_postgres();
select throws_ok(
  $$update public.restaurants set halal_certified_by = ' ' where id = tests.uid('rest_a')$$,
  '23514', null, 'the table takes no empty name'
);
select throws_ok(
  $$update public.restaurants set halal_certified_by = E'Example\nBoard'
    where id = tests.uid('rest_a')$$,
  '23514', null, 'and no line breaks'
);

-- ---------------------------------------------------------------------------------------------
-- Dishes to look at
-- ---------------------------------------------------------------------------------------------

update public.menu_items set name = 'Bacon burger' where id = tests.uid('item_a_published');
select tests.authenticate_as('owner_a');
select is(
  tests.halal('rest_a') -> 'dishes_to_check', '["Bacon burger"]', 'a dish that names pork is one'
);
select tests.as_postgres();
update public.menu_items set name = 'Beef stew', description = 'Slow cooked in red wine'
where id = tests.uid('item_a_published');
select tests.authenticate_as('owner_a');
select is(
  tests.halal('rest_a') -> 'dishes_to_check', '["Beef stew"]', 'so is one made with alcohol'
);
select tests.as_postgres();
update public.menu_items set name = 'Hamburger', description = 'With a root beer'
where id = tests.uid('item_a_published');
select tests.authenticate_as('owner_a');
select is(tests.halal('rest_a') -> 'dishes_to_check', '[]', 'a hamburger with a root beer is not');
select tests.as_postgres();
insert into public.item_tags (item_id, tag_code, restaurant_id, status, source, confirmed_at)
values (
  tests.uid('item_a_published'), 'halal', tests.uid('rest_a'), 'ask_staff', 'owner', now()
)
on conflict (item_id, tag_code) do update set status = 'ask_staff';
select tests.authenticate_as('owner_a');
select is(
  tests.halal('rest_a') -> 'dishes_to_check', '["Hamburger"]',
  'one the kitchen says to ask about is'
);
select tests.as_postgres();
delete from public.item_tags where item_id = tests.uid('item_a_published') and tag_code = 'halal';
update public.menu_items set name = 'Bacon burger' where id = tests.uid('item_a_draft');
update public.menu_items set name = 'Bacon burger' where id = tests.uid('item_b_published');
select tests.authenticate_as('owner_a');
select is(
  tests.halal('rest_a') -> 'dishes_to_check', '[]', 'only what guests see now is looked at'
);
select tests.authenticate_as('owner_b');
select is(
  tests.halal('rest_b') -> 'dishes_to_check', '["Bacon burger"]',
  'and each restaurant hears about its own dishes'
);

-- ---------------------------------------------------------------------------------------------
-- Taking it back
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  public.save_halal(tests.uid('rest_a'), null) -> 'settings' -> 'halal' -> 'certified_by', 'null',
  'it is taken back'
);
select is(
  tests.halal_log('rest_a') -> -1, 'null', 'which the log keeps too'
);
select is(jsonb_array_length(tests.halal_log('rest_a')), 4, 'with every name before it');
select tests.as_anon();
select is(tests.said('test-a'), null, 'guests see nothing any more');
select is(
  public.get_published_menu('test-a') -> 'halal_certified_by', 'null', 'and the menu chat neither'
);

-- ---------------------------------------------------------------------------------------------
-- What helps the functions is nobody's
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(
  not has_function_privilege('authenticated', 'private.halal_dishes_to_check(uuid)', 'execute'),
  'nobody asks for another restaurant''s dishes to check'
);
select ok(
  not has_function_privilege('anon', 'public.save_halal(uuid, text)', 'execute'),
  'and signed-out visitors cannot even try'
);
select ok(
  has_function_privilege('anon', 'public.get_restaurant_profile(text)', 'execute'),
  'everyone can still open a restaurant'
);

select * from finish();
rollback;
