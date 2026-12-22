-- Opening a restaurant: what it still needs, its tables and their QR codes, the welcome gift, and
-- who may do which.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(62);

-- The shared world gives every restaurant a gift; a new one has none.
delete from public.offers where restaurant_id = tests.uid('rest_d');

create function tests.labels(p_answer jsonb)
returns text[]
language sql
as $$
  select coalesce(array_agg(t ->> 'label'), '{}')
  from jsonb_array_elements(coalesce(p_answer -> 'opening', p_answer) -> 'tables') t
$$;
create function tests.code_of(p_label text)
returns text
language sql
as $$
  select t ->> 'code'
  from jsonb_array_elements(public.get_opening(tests.uid('rest_d')) -> 'tables') t
  where t ->> 'label' = p_label
$$;
create function tests.table_id(p_label text)
returns uuid
language sql
as $$
  select (t ->> 'id')::uuid
  from jsonb_array_elements(public.get_opening(tests.uid('rest_d')) -> 'tables') t
  where t ->> 'label' = p_label
$$;
create function tests.gift(p_changes jsonb default '{}')
returns jsonb
language sql
as $$
  select '{"title": "Welcome to Test Kitchen D", "description": "A free dessert", "min_spend_cents": null, "dine_in_only": true, "expiry_days": 14}'::jsonb
    || p_changes
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.get_opening(tests.uid('rest_d'))$$, '42501', null, 'nobody looks without signing in'
);
select throws_ok(
  $$select public.open_restaurant(tests.uid('rest_d'))$$, '42501', null, 'or opens a restaurant'
);
select tests.as_service();
select throws_ok(
  $$select public.open_restaurant(tests.uid('rest_d'))$$, '42501', null,
  'the service role does not open restaurants'
);
select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.get_opening(tests.uid('rest_d'))$$, '42501', null, 'an anonymous session runs none'
);
select tests.authenticate_as_anonymous('owner_d');
select throws_ok(
  $$select public.add_tables(tests.uid('rest_d'), array['1'])$$, '42501', null,
  'not even with an owner''s account behind it'
);
select tests.authenticate_as('owner_b');
select throws_ok(
  $$select public.get_opening(tests.uid('rest_d'))$$, '42501', null,
  'another restaurant''s owner sees nothing'
);
select throws_ok(
  $$select public.add_tables(tests.uid('rest_d'), array['1'])$$, '42501', null, 'adds no tables'
);
select throws_ok(
  $$select public.add_counter_code(tests.uid('rest_d'))$$, '42501', null, 'makes no code'
);
select throws_ok(
  $$select public.save_welcome_gift(tests.uid('rest_d'), tests.gift())$$, '42501', null,
  'sets no gift'
);
select throws_ok(
  $$select public.open_restaurant(tests.uid('rest_d'))$$, '42501', null, 'and opens nothing'
);
select is(
  public.rename_table(tests.uid('table_a'), 'Mine'), '{"ok": false, "error": "not_found"}'::jsonb,
  'another restaurant''s table is not there to rename'
);
select is(
  public.remove_table(tests.uid('table_a')), '{"ok": false, "error": "not_found"}'::jsonb,
  'or to take away'
);

-- ---------------------------------------------------------------------------------------------
-- A draft, as its owner finds it
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_d');
select is(
  public.get_opening(tests.uid('rest_d')) - 'needs' - 'has_draft_menu',
  '{"status": "draft", "opened_at": null, "currency": "CAD", "takes_orders": true, "gift": null, "tables": [], "counter": null}'::jsonb,
  'a new restaurant has no gift, no tables and no code'
);
select ok(
  public.get_opening(tests.uid('rest_d')) -> 'needs' ? 'details',
  'without an address and hours it needs its details'
);

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

select is(
  tests.labels(public.add_tables(tests.uid('rest_d'), array['2', '1', ' Patio   3 ', '10'])),
  array['2', '1', 'Patio 3', '10'], 'tables keep the order they were typed in, with tidy names'
);
select ok(
  (select bool_and(t ->> 'code' ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$')
   from jsonb_array_elements(public.get_opening(tests.uid('rest_d')) -> 'tables') t),
  'each has a code of its own'
);
select is(
  (select count(distinct t ->> 'code')::int
   from jsonb_array_elements(public.get_opening(tests.uid('rest_d')) -> 'tables') t),
  4, 'and no two are the same'
);
create temporary table kept as select tests.code_of('Patio 3') as patio, tests.table_id('1') as one;
grant select on kept to anon;
select is(
  tests.labels(public.add_tables(tests.uid('rest_d'), array['patio 3', '1', 'Bar', 'BAR'])),
  array['2', '1', 'Patio 3', '10', 'Bar'], 'names already there are left alone, whatever their case'
);
select is(tests.code_of('Patio 3'), (select patio from kept), 'and so are their codes');
select throws_ok(
  $$select public.add_tables(tests.uid('rest_d'), array['5', '  '])$$, '22023', null,
  'a table needs a name'
);
select throws_ok(
  $$select public.add_tables(tests.uid('rest_d'), array[repeat('x', 31)])$$, '22023', null,
  'of at most 30 characters'
);
select throws_ok(
  $$select public.add_tables(tests.uid('rest_d'), '{}')$$, '22023', null, 'adding none is a mistake'
);
select is(
  public.add_tables(tests.uid('rest_d'), (select array_agg('T' || n) from generate_series(1, 196) n)),
  '{"ok": false, "error": "too_many"}'::jsonb, 'there are at most 200'
);
select is(
  jsonb_array_length(public.get_opening(tests.uid('rest_d')) -> 'tables'), 5,
  'and then none of them is added'
);

select is(
  public.rename_table((select one from kept), 'bar'),
  '{"ok": false, "error": "name_taken"}'::jsonb, 'two tables never have one name'
);
select is(
  tests.labels(public.rename_table((select one from kept), '  Window  1 ')),
  array['2', 'Window 1', 'Patio 3', '10', 'Bar'], 'a table is renamed in its place'
);
select is(
  tests.labels(public.rename_table((select one from kept), 'WINDOW 1')),
  array['2', 'WINDOW 1', 'Patio 3', '10', 'Bar'], 'its own name is not taken'
);
select throws_ok(
  $$select public.rename_table((select one from kept), '')$$, '22023', null, 'it keeps a name'
);

select is(
  tests.labels(public.remove_table(tests.table_id('Patio 3'))),
  array['2', 'WINDOW 1', '10', 'Bar'], 'a table can be taken away'
);
select is(
  tests.labels(public.add_tables(tests.uid('rest_d'), array['PATIO 3'])),
  array['2', 'WINDOW 1', '10', 'Bar', 'PATIO 3'], 'and come back, at the end'
);
select is(tests.code_of('PATIO 3'), (select patio from kept), 'with the code that is printed already');
create temporary table gone as select tests.table_id('Bar') as bar;
select is(
  public.remove_table((select bar from gone)) -> 'ok', 'true'::jsonb, 'taking one away'
);
select is(
  public.remove_table((select bar from gone)) -> 'ok', 'true'::jsonb, 'twice is fine'
);
select is(
  public.rename_table((select bar from gone), 'Bar 2'), '{"ok": false, "error": "not_found"}'::jsonb,
  'one that is gone is not renamed'
);
select is(
  tests.labels(public.rename_table(tests.table_id('10'), 'Bar')),
  array['2', 'WINDOW 1', 'Bar', 'PATIO 3'], 'another table can have its name'
);

-- ---------------------------------------------------------------------------------------------
-- The code for the whole restaurant
-- ---------------------------------------------------------------------------------------------

select ok(
  public.add_counter_code(tests.uid('rest_d')) -> 'opening' -> 'counter' ->> 'code'
    ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$',
  'the whole restaurant has a code too'
);
select is(
  public.add_counter_code(tests.uid('rest_d')) -> 'opening' -> 'counter',
  public.get_opening(tests.uid('rest_d')) -> 'counter', 'one, however often it is asked for'
);
select is(
  (select count(*)::int from public.qr_codes
   where restaurant_id = tests.uid('rest_d') and kind = 'counter'),
  1, 'and there is no second one'
);

-- ---------------------------------------------------------------------------------------------
-- The welcome gift
-- ---------------------------------------------------------------------------------------------

select is(
  (public.save_welcome_gift(tests.uid('rest_d'), tests.gift()) -> 'opening' -> 'gift') - 'id',
  tests.gift(), 'the first gift is saved as it was written'
);
create temporary table first_gift as
  select public.get_opening(tests.uid('rest_d')) -> 'gift' ->> 'id' as id;
select is(
  public.save_welcome_gift(
    tests.uid('rest_d'),
    tests.gift('{"title": "Other", "description": " A free  coffee ", "min_spend_cents": 1500, "dine_in_only": false, "expiry_days": 30}')
  ) -> 'opening' -> 'gift',
  tests.gift('{"description": "A free coffee", "min_spend_cents": 1500, "dine_in_only": false, "expiry_days": 30}')
    || jsonb_build_object('id', (select id from first_gift)),
  'changing it changes that gift, and its title stays'
);
select throws_ok(
  $$select public.save_welcome_gift(tests.uid('rest_d'), tests.gift('{"description": " "}'))$$,
  '22023', null, 'a gift says what it is'
);
select throws_ok(
  $$select public.save_welcome_gift(tests.uid('rest_d'), tests.gift('{"expiry_days": null}'))$$,
  '22023', null, 'and how long it lasts'
);
select throws_ok(
  $$select public.save_welcome_gift(tests.uid('rest_d'), tests.gift('{"min_spend_cents": -5}'))$$,
  '22023', null, 'the least to spend is not below zero'
);

-- ---------------------------------------------------------------------------------------------
-- Opening
-- ---------------------------------------------------------------------------------------------

reset role;
update public.menus set status = 'archived'
where restaurant_id = tests.uid('rest_d') and status = 'published';
select tests.authenticate_as('owner_d');
select is(
  public.open_restaurant(tests.uid('rest_d')),
  '{"ok": false, "error": "not_ready", "needs": ["details", "menu"]}'::jsonb,
  'a restaurant without details or a menu stays closed'
);
update public.restaurants set city = 'Hamilton', region = 'ON',
  hours = '[{"day": 1, "open": "11:00", "close": "21:00"}]'
where id = tests.uid('rest_d');
select is(
  public.open_restaurant(tests.uid('rest_d')),
  '{"ok": false, "error": "not_ready", "needs": ["menu"]}'::jsonb, 'then only its menu is missing'
);
reset role;
select is(
  (select status::text from public.restaurants where id = tests.uid('rest_d')), 'draft',
  'and it is still a draft'
);
insert into public.menus (id, restaurant_id, name, status, published_at)
values (tests.uid('menu_open'), tests.uid('rest_d'), 'Opening menu', 'published', now());
insert into public.menu_sections (id, restaurant_id, menu_id, name)
values (tests.uid('section_open'), tests.uid('rest_d'), tests.uid('menu_open'), 'Mains');
select tests.authenticate_as('owner_d');
select is(
  public.open_restaurant(tests.uid('rest_d')) -> 'needs', '["menu"]'::jsonb,
  'a menu with nothing on it is not one'
);
reset role;
insert into public.menu_items (restaurant_id, section_id, name, base_price_cents)
values (tests.uid('rest_d'), tests.uid('section_open'), 'Soup', 900);
insert into public.restaurant_members (restaurant_id, user_id, role)
values (tests.uid('rest_d'), tests.uid('manager_a'), 'manager');

select tests.as_anon();
select is(
  (select count(*)::int from public.resolve_qr_code((select patio from kept))), 0,
  'before it opens, its codes lead nowhere'
);
select tests.authenticate_as('manager_a');
select is(
  public.open_restaurant(tests.uid('rest_d')), '{"ok": false, "error": "owner_only"}'::jsonb,
  'a manager sets things up, and the owner opens'
);
select is(
  public.get_opening(tests.uid('rest_d')) -> 'needs', '[]'::jsonb, 'a manager sees that nothing is missing'
);

select tests.authenticate_as('owner_d');
select is(
  public.open_restaurant(tests.uid('rest_d')) -> 'opening' ->> 'status', 'live', 'its owner opens it'
);
select ok(
  (public.get_opening(tests.uid('rest_d')) ->> 'opened_at') is not null, 'and when is kept'
);
create temporary table opened as
  select public.get_opening(tests.uid('rest_d')) ->> 'opened_at' as at;
select is(
  public.open_restaurant(tests.uid('rest_d')) -> 'ok', 'true'::jsonb, 'opening it again is fine'
);
select is(
  public.get_opening(tests.uid('rest_d')) ->> 'opened_at', (select at from opened),
  'and changes nothing'
);
select is(
  (select count(*)::int from public.audit_log
   where restaurant_id = tests.uid('rest_d') and action = 'restaurant.opened'),
  1, 'the log says so once'
);
select throws_ok(
  $$update public.restaurants set opened_at = now() where id = tests.uid('rest_d')$$, '42501', null,
  'nobody writes the date by hand'
);

-- ---------------------------------------------------------------------------------------------
-- What guests then find
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select is(
  (select p.welcome_offer ->> 'reward_description' from public.get_restaurant_profile('test-d') p),
  'A free coffee', 'guests see the restaurant and its gift'
);
reset role;
select is(
  (select array[r.restaurant_slug, r.table_label]
   from public.resolve_qr_code((select patio from kept)) r),
  array['test-d', 'PATIO 3'], 'a table''s code opens it at that table'
);
select is(
  (select r.table_label
   from public.resolve_qr_code((
     select code from public.qr_codes where restaurant_id = tests.uid('rest_d') and kind = 'counter'
   )) r),
  null, 'and the restaurant''s own code at no table'
);
select is(
  (select count(*)::int
   from public.resolve_qr_code((
     select q.code from public.qr_codes q where q.table_id = (select bar from gone)
   ))),
  0, 'the code of a table that was taken away leads nowhere'
);
select tests.authenticate_as('owner_d');
select is(
  (select t -> 'scan_count' from jsonb_array_elements(public.get_opening(tests.uid('rest_d')) -> 'tables') t
   where t ->> 'label' = 'PATIO 3'),
  '1'::jsonb, 'and its owner sees that it was scanned'
);
select ok(
  public.get_opening(tests.uid('rest_d')) -> 'has_draft_menu' is not null, 'with the drafts there are'
);

select * from finish();
rollback;
