-- Who can read what: every table, as five different signed-in people.
-- Owner A and manager A see restaurant A's rows; owner B sees B's; guest G sees only their own
-- rows; a signed-in stranger sees nothing but the public tag list.
-- Anonymous access is covered in 010_privileges (anon has no table privileges at all).
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(180);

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

-- Owner A
select tests.authenticate_as('owner_a');
select is(tests.visible(table_name), owner_a, 'owner A sees ' || owner_a || ' rows of ' || table_name)
from expected order by table_name;

-- Manager A
select tests.authenticate_as('manager_a');
select is(tests.visible(table_name), manager_a, 'manager A sees ' || manager_a || ' rows of ' || table_name)
from expected order by table_name;

-- Owner B
select tests.authenticate_as('owner_b');
select is(tests.visible(table_name), owner_b, 'owner B sees ' || owner_b || ' rows of ' || table_name)
from expected order by table_name;

-- Guest G
select tests.authenticate_as('guest_g');
select is(tests.visible(table_name), guest_g, 'guest G sees ' || guest_g || ' rows of ' || table_name)
from expected order by table_name;

-- A signed-in stranger
select tests.authenticate_as('stranger');
select is(tests.visible(table_name), stranger, 'a stranger sees ' || stranger || ' rows of ' || table_name)
from expected order by table_name;

select tests.as_postgres();

select * from finish();
rollback;
