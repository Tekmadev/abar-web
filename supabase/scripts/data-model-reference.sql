-- Prints the reference part of docs/DATA_MODEL.md (tables, columns, indexes, triggers, policies,
-- enums) from a database that has every migration:
--   psql "$DB_URL" -X -q -tA -f supabase/scripts/data-model-reference.sql
with tables as (
  select c.oid, c.relname, c.relkind
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'v')
),
sections as (
  select t.relname,
    '### `' || t.relname || '`' || case when t.relkind = 'v' then ' (view)' else '' end || E'\n\n'
    || coalesce(obj_description(t.oid, 'pg_class') || E'\n\n', '')
    || E'| Column | Type | Null | Default |\n|---|---|---|---|\n'
    || (
      select string_agg(
        '| `' || a.attname || '` | ' || replace(format_type(a.atttypid, a.atttypmod), 'public.', '')
        || ' | ' || case when a.attnotnull then 'no' else 'yes' end
        || ' | ' || coalesce('`' || replace(pg_get_expr(d.adbin, d.adrelid), '|', '\|') || '`', '')
        || ' |', E'\n' order by a.attnum)
      from pg_attribute a
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
    )
    || coalesce(E'\n\nIndexes: ' || (
      select string_agg('`' || i.indexname || '`', ', ' order by i.indexname)
      from pg_indexes i where i.schemaname = 'public' and i.tablename = t.relname
    ), '')
    || coalesce(E'\n\nTriggers: ' || (
      select string_agg(distinct '`' || tg.tgname || '`', ', ')
      from pg_trigger tg where tg.tgrelid = t.oid and not tg.tgisinternal
    ), '')
    || coalesce(E'\n\nPolicies:\n' || (
      select string_agg('- ' || p.policyname || ' (' || p.cmd || ', ' || array_to_string(p.roles, ', ') || ')',
        E'\n' order by p.policyname)
      from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname
    ), case when t.relkind = 'r' then E'\n\nPolicies: none (no client access).' else '' end)
    as body
  from tables t
)
select E'## Reference\n\nGenerated from the migrations by `supabase/scripts/data-model-reference.sql`.\n\n'
  || '### Enums' || E'\n\n| Enum | Values |\n|---|---|\n'
  || (
    select string_agg('| `' || t.typname || '` | ' || (
      select string_agg('`' || e.enumlabel || '`', ', ' order by e.enumsortorder)
      from pg_enum e where e.enumtypid = t.oid
    ) || ' |', E'\n' order by t.typname)
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typtype = 'e'
  )
  || E'\n\n' || string_agg(body, E'\n\n' order by relname)
from sections;
