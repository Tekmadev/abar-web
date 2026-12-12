-- Who can read what: every table, as five different signed-in people.
-- Owner A and manager A see restaurant A's rows; owner B sees B's; guest G sees only their own
-- rows; a signed-in stranger sees nothing but the public tag list. Tables with no client access
-- at all (closed below) refuse every one of them.
-- Anonymous access is covered in 010_privileges (anon has no table privileges at all).
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(201);

create temporary table expected (
  table_name text primary key,
  owner_a integer not null,
  manager_a integer not null,
  owner_b integer not null,
  guest_g integer not null,
  stranger integer not null
);
grant select on expected to authenticated;

insert into expected values
  ('restaurants',           1, 1, 1, 0, 0),
  ('restaurant_members',    2, 2, 1, 0, 0),
  ('staff',                 1, 1, 1, 0, 0),
  ('devices',               1, 1, 1, 0, 0),
  ('dining_tables',         1, 1, 1, 0, 0),
  ('qr_codes',              1, 1, 1, 0, 0),
  ('tags',                 19, 19, 19, 19, 19),
  ('availability_windows',  1, 1, 1, 0, 0),
  ('menu_imports',          1, 1, 1, 0, 0),
  ('menus',                 2, 2, 2, 0, 0),
  ('menu_sections',         2, 2, 2, 0, 0),
  ('menu_items',            2, 2, 2, 0, 0),
  ('item_variants',         4, 4, 4, 0, 0),
  ('modifier_groups',       1, 1, 1, 0, 0),
  ('item_modifier_groups',  2, 2, 2, 0, 0),
  ('modifier_options',      2, 2, 2, 0, 0),
  ('item_tags',             4, 4, 4, 0, 0),
  ('guests',                0, 0, 0, 1, 0),
  ('guest_restaurants',     2, 2, 1, 1, 0),
  ('consents',              0, 0, 0, 1, 0),
  ('current_consents',      0, 0, 0, 1, 0),
  ('offers',                1, 1, 1, 0, 0),
  ('rewards',               2, 2, 1, 1, 0),
  ('redemption_attempts',   1, 1, 1, 0, 0),
  ('points_ledger',         2, 2, 1, 1, 0),
  ('referrals',             1, 1, 1, 1, 0),
  ('orders',                1, 1, 1, 1, 0),
  ('order_items',           1, 1, 1, 1, 0),
  ('order_events',          1, 1, 1, 1, 0),
  ('printers',              1, 1, 1, 0, 0),
  ('print_jobs',            1, 1, 1, 0, 0),
  ('push_tokens',           0, 0, 0, 1, 0),
  ('automations',           1, 1, 1, 0, 0),
  ('messages',              1, 1, 1, 0, 0),
  ('ratings',               1, 1, 1, 1, 0),
  ('audit_log',             1, 1, 1, 0, 0);

-- No client access at all: no grant, so reading fails for everyone (server code only).
create temporary table closed (table_name text primary key);
grant select on closed to authenticated;

insert into closed values
  ('chat_messages'),
  ('chat_sessions'),
  ('lead_submission_attempts'),
  ('restaurant_leads');

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v')
     and c.relname not in (select table_name from expected union all select table_name from closed)),
  null,
  'every table and view in public is listed in this file'
);

-- Owner A
select tests.authenticate_as('owner_a');
select is(tests.visible(table_name), owner_a, 'owner A sees ' || owner_a || ' rows of ' || table_name)
from expected order by table_name;
select throws_ok(format('select count(*) from public.%I', table_name), '42501', null,
  'owner A cannot read ' || table_name)
from closed order by table_name;

-- Manager A
select tests.authenticate_as('manager_a');
select is(tests.visible(table_name), manager_a, 'manager A sees ' || manager_a || ' rows of ' || table_name)
from expected order by table_name;
select throws_ok(format('select count(*) from public.%I', table_name), '42501', null,
  'manager A cannot read ' || table_name)
from closed order by table_name;

-- Owner B
select tests.authenticate_as('owner_b');
select is(tests.visible(table_name), owner_b, 'owner B sees ' || owner_b || ' rows of ' || table_name)
from expected order by table_name;
select throws_ok(format('select count(*) from public.%I', table_name), '42501', null,
  'owner B cannot read ' || table_name)
from closed order by table_name;

-- Guest G
select tests.authenticate_as('guest_g');
select is(tests.visible(table_name), guest_g, 'guest G sees ' || guest_g || ' rows of ' || table_name)
from expected order by table_name;
select throws_ok(format('select count(*) from public.%I', table_name), '42501', null,
  'guest G cannot read ' || table_name)
from closed order by table_name;

-- A signed-in stranger
select tests.authenticate_as('stranger');
select is(tests.visible(table_name), stranger, 'a stranger sees ' || stranger || ' rows of ' || table_name)
from expected order by table_name;
select throws_ok(format('select count(*) from public.%I', table_name), '42501', null,
  'a stranger cannot read ' || table_name)
from closed order by table_name;

select tests.as_postgres();

select * from finish();
rollback;
