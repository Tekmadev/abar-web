-- Baseline checks that stay true as the schema grows.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

select ok(
  current_setting('server_version_num')::int >= 170000,
  'the database runs Postgres 17 or later, like abar-dev'
);

-- The database is the security boundary: every table in public must have row level security on.
select is(
  (
    select count(*)::int
    from pg_catalog.pg_tables
    where schemaname = 'public' and not rowsecurity
  ),
  0,
  'every table in public has row level security on'
);

-- Anonymous visitors must not be able to create objects in public.
select ok(
  not has_schema_privilege('anon', 'public', 'CREATE'),
  'anon cannot create objects in public'
);

select * from finish();
rollback;
