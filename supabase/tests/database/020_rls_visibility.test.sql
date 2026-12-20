-- Who can read what: every table, as six different signed-in people.
-- Owner A and manager A see restaurant A's rows; owner B sees B's; guest G sees only their own
-- rows; a signed-in stranger and an anonymous app session see nothing but the public tag list.
-- null means the role may not read the table at all (no grant): the AI's logs, consent
-- wordings, legal versions, merge tickets, the restaurant lead tables and app releases are server
-- only.
-- Access without signing in is covered in 010_privileges (anon has no table privileges at all).
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(289);

create temporary table expected (
  table_name text primary key,
  owner_a integer,
  manager_a integer,
  owner_b integer,
  guest_g integer,
  stranger integer,
  anon_x integer
);
grant select on expected to authenticated;

insert into expected values
  ('restaurants',           1, 1, 1, 0, 0, 0),
  ('restaurant_members',    2, 2, 1, 0, 0, 0),
  ('staff',                 1, 1, 1, 0, 0, 0),
  ('devices',               1, 1, 1, 0, 0, 0),
  ('dining_tables',         1, 1, 1, 0, 0, 0),
  ('qr_codes',              1, 1, 1, 0, 0, 0),
  ('tags',                 19, 19, 19, 19, 19, 19),
  ('availability_windows',  1, 1, 1, 0, 0, 0),
  ('menu_imports',          1, 1, 1, 0, 0, 0),
  ('menu_import_parts',     null, null, null, null, null, null),
  ('menus',                 2, 2, 2, 0, 0, 0),
  ('menu_sections',         2, 2, 2, 0, 0, 0),
  ('menu_items',            2, 2, 2, 0, 0, 0),
  ('item_variants',         4, 4, 4, 0, 0, 0),
  ('modifier_groups',       1, 1, 1, 0, 0, 0),
  ('item_modifier_groups',  2, 2, 2, 0, 0, 0),
  ('modifier_options',      2, 2, 2, 0, 0, 0),
  ('item_tags',             4, 4, 4, 0, 0, 0),
  ('guests',                0, 0, 0, 1, 0, 0),
  ('guest_restaurants',     2, 2, 1, 1, 0, 0),
  ('consents',              0, 0, 0, 1, 0, 0),
  ('current_consents',      0, 0, 0, 1, 0, 0),
  ('consent_wordings',      null, null, null, null, null, null),
  ('legal_versions',        null, null, null, null, null, null),
  ('legal_acceptances',     0, 0, 0, 1, 0, 0),
  ('offers',                1, 1, 1, 0, 0, 0),
  ('rewards',               2, 2, 1, 1, 0, 0),
  ('redemption_attempts',   1, 1, 1, 0, 0, 0),
  ('points_ledger',         2, 2, 1, 1, 0, 0),
  ('bills',                 1, 1, 1, 1, 0, 0),
  ('referrals',             1, 1, 1, 1, 0, 0),
  ('orders',                1, 1, 1, 1, 0, 0),
  ('order_items',           1, 1, 1, 1, 0, 0),
  ('order_events',          1, 1, 1, 1, 0, 0),
  ('printers',              1, 1, 1, 0, 0, 0),
  ('print_jobs',            1, 1, 1, 0, 0, 0),
  ('push_tokens',           0, 0, 0, 1, 0, 0),
  ('recent_restaurants',    0, 0, 0, 1, 0, 0),
  ('automations',           1, 1, 1, 0, 0, 0),
  ('messages',              1, 1, 1, 0, 0, 0),
  ('ratings',               1, 1, 1, 1, 0, 0),
  ('chat_sessions',         null, null, null, null, null, null),
  ('chat_messages',         null, null, null, null, null, null),
  ('merge_tickets',         null, null, null, null, null, null),
  ('restaurant_leads',      null, null, null, null, null, null),
  ('lead_submission_attempts', null, null, null, null, null, null),
  ('app_releases',          null, null, null, null, null, null),
  ('audit_log',             1, 1, 1, 0, 0, 0);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v')
     and c.relname not in (select table_name from expected)),
  null,
  'every table and view in public is listed in this file'
);

-- Owner A
select tests.authenticate_as('owner_a');
select is(tests.can_see(table_name), owner_a,
  'owner A sees ' || coalesce(owner_a::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

-- Manager A
select tests.authenticate_as('manager_a');
select is(tests.can_see(table_name), manager_a,
  'manager A sees ' || coalesce(manager_a::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

-- Owner B
select tests.authenticate_as('owner_b');
select is(tests.can_see(table_name), owner_b,
  'owner B sees ' || coalesce(owner_b::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

-- Guest G
select tests.authenticate_as('guest_g');
select is(tests.can_see(table_name), guest_g,
  'guest G sees ' || coalesce(guest_g::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

-- A signed-in stranger
select tests.authenticate_as('stranger');
select is(tests.can_see(table_name), stranger,
  'a stranger sees ' || coalesce(stranger::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

-- An anonymous app session
select tests.authenticate_as_anonymous('anon_x');
select is(tests.can_see(table_name), anon_x,
  'an anonymous session sees ' || coalesce(anon_x::text, 'no access to') || ' rows of ' || table_name)
from expected order by table_name;

select tests.as_postgres();

select * from finish();
rollback;
