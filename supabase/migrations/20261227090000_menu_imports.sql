-- W3: a menu read from files (build plan 9.2; docs/DATA_MODEL.md, "Importing a menu").
--
-- * start_menu_import(restaurant, import, files) says where the files go and counts the day's
--   imports, because each one costs money to read.
-- * The web server reads them (apps/web/lib/menu-import). An import is its own queue: whoever leases
--   it reads what is not read yet, part by part, and a server that stops halfway lets the lease run
--   out, so that the next one goes on from there.
-- * finish_menu_import(import, result) writes the drafts in one transaction. Every dish the reader
--   was not sure of needs a look before publishing, with the reason, and every tag is a suggestion
--   that guests do not see until the owner confirms it.
-- * get_menu_import(import) is what the owner's screen shows meanwhile.

-- ---------------------------------------------------------------------------------------------
-- Where the files go
-- ---------------------------------------------------------------------------------------------

-- Private. There are no policies on storage.objects: the server makes an address for each file that
-- takes one upload, and reads it with the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-imports', 'menu-imports', false, 26214400,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------------------------

alter table public.menu_imports
  add column file_names text[] not null default '{}',
  -- What the reader says to the owner, such as "The prices on page 2 are blurred".
  add column notes text[] not null default '{}',
  add column input_tokens integer check (input_tokens >= 0),
  add column output_tokens integer check (output_tokens >= 0),
  -- Until then one server is reading it, and no other may.
  add column lease_until timestamptz,
  add column runs integer not null default 0 check (runs >= 0),
  add column retries integer not null default 0 check (retries >= 0),
  add column finished_at timestamptz,
  add column files_deleted_at timestamptz,
  add constraint menu_imports_id_restaurant_key unique (id, restaurant_id);

create index menu_imports_created_idx on public.menu_imports (created_at);

-- Starting one is a function now, which counts them.
drop policy "members queue menu imports" on public.menu_imports;
revoke insert on public.menu_imports from authenticated;
revoke insert (restaurant_id, files) on public.menu_imports from authenticated;

alter table public.menu_items
  add column review_reasons text[] not null default '{}' check (
    review_reasons <@ array['name', 'description', 'price', 'sizes', 'choices', 'tags', 'twice']
  );

comment on column public.menu_items.review_reasons is
  'What the import was not sure of, while needs_review is true.';

-- One request to Claude each, kept as soon as it is answered, so that nothing is read twice.
create table public.menu_import_parts (
  import_id uuid not null,
  restaurant_id uuid not null,
  -- Files read together: all the photos, or one PDF, or one spreadsheet.
  file_group smallint not null check (file_group between 0 and 9),
  -- 'outline' finds the sections; 'dishes' reads some of them.
  kind text not null check (kind in ('outline', 'dishes')),
  position smallint not null check (position between 0 and 199),
  -- The sections it reads, for the owner's screen.
  sections text[] not null default '{}',
  task jsonb not null default '{}' check (jsonb_typeof(task) = 'object'),
  status text not null default 'waiting' check (status in ('waiting', 'read', 'failed')),
  attempts smallint not null default 0 check (attempts >= 0),
  answer jsonb check (jsonb_typeof(answer) = 'object'),
  error text check (length(error) <= 60),
  model text check (length(model) <= 100),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (import_id, file_group, kind, position),
  foreign key (import_id, restaurant_id)
    references public.menu_imports (id, restaurant_id) on delete cascade,
  constraint menu_import_parts_read_has_answer check (status <> 'read' or answer is not null)
);

create index menu_import_parts_restaurant_idx on public.menu_import_parts (restaurant_id);

comment on table public.menu_import_parts is
  'What was asked of Claude while reading a menu, and what it answered. Server only.';

create trigger menu_import_parts_set_updated_at
  before update on public.menu_import_parts
  for each row execute function private.set_updated_at();

-- No grants and no policies: nobody signed in reads or writes these.
alter table public.menu_import_parts enable row level security;

-- ---------------------------------------------------------------------------------------------
-- The owner's side
-- ---------------------------------------------------------------------------------------------

-- p_files: [{ name, type }], type being 'pdf', 'jpg', 'png', 'webp', 'heic', 'csv' or 'xlsx'.
-- { ok: true, files: [path, ...] }, in the same order, or { ok: false, error }:
-- * 'daily_limit': the restaurant had its imports for today
-- * 'busy': everyone together had
-- * 'too_many': no room for another menu
-- p_import_id is the page's, so a retry gets the same answer.
create function public.start_menu_import(p_restaurant_id uuid, p_import_id uuid, p_files jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_restaurant_per_day constant int := 10;
  c_per_day constant int := 40;
  v_files text[];
begin
  perform private.require_member(p_restaurant_id);
  if p_import_id is null
    or jsonb_typeof(p_files) is distinct from 'array'
    or jsonb_array_length(p_files) not between 1 and 10
    or exists (
      select 1 from jsonb_array_elements(p_files) f
      where jsonb_typeof(f) <> 'object'
        or coalesce(f ->> 'type', '') not in ('pdf', 'jpg', 'png', 'webp', 'heic', 'csv', 'xlsx')
        or length(btrim(coalesce(f ->> 'name', ''))) not between 1 and 200
        or f ->> 'name' ~ '[[:cntrl:]]'
    )
  then
    raise exception 'An import has an id and 1 to 10 files with a name and a type'
      using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('menu_imports', 0));

  select i.files into v_files
  from public.menu_imports i
  where i.id = p_import_id and i.restaurant_id = p_restaurant_id;
  if found then
    return jsonb_build_object('ok', true, 'files', to_jsonb(v_files));
  end if;

  if (
    select count(*) from public.menus m
    where m.restaurant_id = p_restaurant_id and m.status <> 'archived' and m.draft_of is null
  ) >= (private.menu_limits()).menus then
    return private.menu_refusal('too_many');
  end if;
  if (
    select count(*) from public.menu_imports i
    where i.restaurant_id = p_restaurant_id and i.created_at > now() - interval '24 hours'
  ) >= c_restaurant_per_day then
    return private.menu_refusal('daily_limit');
  end if;
  if (
    select count(*) from public.menu_imports i where i.created_at > now() - interval '24 hours'
  ) >= c_per_day then
    return private.menu_refusal('busy');
  end if;

  select array_agg(format('%s/%s/%s.%s', p_restaurant_id, p_import_id, f.n, f.value ->> 'type') order by f.n)
  into v_files
  from jsonb_array_elements(p_files) with ordinality f (value, n);
  insert into public.menu_imports (id, restaurant_id, files, file_names, created_by)
  select p_import_id, p_restaurant_id, v_files, array_agg(btrim(f.value ->> 'name') order by f.n),
    (select auth.uid())
  from jsonb_array_elements(p_files) with ordinality f (value, n);
  return jsonb_build_object('ok', true, 'files', to_jsonb(v_files));
end;
$$;

comment on function public.start_menu_import(uuid, uuid, jsonb) is
  'For an owner or manager: where the files of a new import go. At most 10 a day for a restaurant.';

-- How an import is doing. Null when there is none, or it is not the caller's.
-- * waiting: nobody is reading it, so the page asks the server to
-- * sections: those found so far, in order, and whether each was read
-- * menus: the drafts it became
create function public.get_menu_import(p_import_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id,
    'restaurant_id', i.restaurant_id,
    'status', i.status,
    'error', i.error,
    'file_names', to_jsonb(i.file_names),
    'notes', to_jsonb(i.notes),
    'waiting', i.status in ('queued', 'processing') and coalesce(i.lease_until <= now(), true),
    'can_retry', i.status = 'failed' and i.retries < 3 and i.files_deleted_at is null,
    'sections', coalesce((
      select jsonb_agg(
        jsonb_build_object('name', s.name, 'read', p.status = 'read')
        order by p.file_group, p.position, s.n
      )
      from public.menu_import_parts p
      cross join lateral unnest(p.sections) with ordinality s (name, n)
      where p.import_id = i.id and p.kind = 'dishes'
    ), '[]'::jsonb),
    'menus', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id, 'name', m.name, 'items', counted.items, 'needs_review', counted.needs_review
        ) order by m.position, m.name
      )
      from public.menus m
      cross join lateral (
        select count(*)::int as items, count(*) filter (where d.needs_review)::int as needs_review
        from public.menu_items d
        join public.menu_sections s on s.id = d.section_id
        where s.menu_id = m.id
      ) counted
      where m.source_import_id = i.id and m.restaurant_id = i.restaurant_id and m.status = 'draft'
    ), '[]'::jsonb)
  )
  from public.menu_imports i
  where i.id = p_import_id
    and not private.is_anonymous_session()
    and private.is_member(i.restaurant_id)
$$;

comment on function public.get_menu_import(uuid) is
  'How a menu import is doing, for its owner. Null when there is no such import.';

-- Reads a failed import again, from the same files: { ok: true }, or { ok: false, error } with
-- 'not_found' (it did not fail, or its files are gone) or 'too_many' (three times already).
create function public.retry_menu_import(p_import_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_import public.menu_imports;
begin
  perform private.require_user(false);
  select i.* into v_import
  from public.menu_imports i
  where i.id = p_import_id and private.is_member(i.restaurant_id)
  for update;
  if v_import.status in ('queued', 'processing') then
    return jsonb_build_object('ok', true);
  end if;
  if v_import.id is null or v_import.status <> 'failed' or v_import.files_deleted_at is not null then
    return private.menu_refusal('not_found');
  end if;
  if v_import.retries >= 3 then
    return private.menu_refusal('too_many');
  end if;
  delete from public.menu_import_parts p where p.import_id = v_import.id and p.status <> 'read';
  update public.menu_imports i
  set status = 'queued', error = null, runs = 0, retries = i.retries + 1, lease_until = null,
    finished_at = null
  where i.id = v_import.id;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.retry_menu_import(uuid) is
  'For an owner or manager: reads a failed import again, at most three times.';

-- ---------------------------------------------------------------------------------------------
-- The reader's side (service role)
-- ---------------------------------------------------------------------------------------------

-- The import, for one server to read during the next minute (hold_menu_import makes it longer), with
-- the parts already asked for. Null when there is nothing to do: another server has it, or it ended.
-- Five servers that all stopped halfway mean that a sixth would too, so then it fails.
create function public.lease_menu_import(p_import_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_import public.menu_imports;
begin
  select i.* into v_import from public.menu_imports i where i.id = p_import_id for update;
  if v_import.id is null
    or v_import.status not in ('queued', 'processing')
    or v_import.lease_until > now()
  then
    return null;
  end if;
  if v_import.runs >= 5 then
    update public.menu_imports i
    set status = 'failed', error = 'unreadable', lease_until = null, finished_at = now()
    where i.id = v_import.id;
    return null;
  end if;
  update public.menu_imports i
  set status = 'processing', lease_until = now() + interval '1 minute', runs = i.runs + 1
  where i.id = v_import.id;
  return (
    select jsonb_build_object(
      'id', v_import.id,
      'restaurant_id', r.id,
      'restaurant_name', r.name,
      'currency', r.currency,
      'files', to_jsonb(v_import.files),
      'file_names', to_jsonb(v_import.file_names),
      'created_at', v_import.created_at,
      'parts', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'file_group', p.file_group, 'kind', p.kind, 'position', p.position,
            'sections', to_jsonb(p.sections), 'task', p.task, 'status', p.status,
            'attempts', p.attempts, 'answer', p.answer, 'error', p.error, 'model', p.model,
            'input_tokens', p.input_tokens, 'cache_read_tokens', p.cache_read_tokens,
            'cache_write_tokens', p.cache_write_tokens, 'output_tokens', p.output_tokens
          ) order by p.file_group, p.kind desc, p.position
        )
        from public.menu_import_parts p where p.import_id = v_import.id
      ), '[]'::jsonb)
    )
    from public.restaurants r where r.id = v_import.restaurant_id
  );
end;
$$;

comment on function public.lease_menu_import(uuid) is
  'Service role only (the menu reader). Takes an import to read for a minute. Null when there is nothing to read.';

-- Another minute. False when the import ended meanwhile, so the reader stops.
create function public.hold_menu_import(p_import_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.menu_imports i set lease_until = now() + interval '1 minute'
  where i.id = p_import_id and i.status = 'processing';
  return found;
end;
$$;

comment on function public.hold_menu_import(uuid) is
  'Service role only (the menu reader). Keeps an import for another minute.';

-- The reader is out of time: the next one may go on at once.
create function public.release_menu_import(p_import_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.menu_imports i set lease_until = null
  where i.id = p_import_id and i.status = 'processing'
$$;

comment on function public.release_menu_import(uuid) is
  'Service role only (the menu reader). Lets another server go on with an import.';

-- Adds parts, or says how they went. p_parts is a list of what lease_menu_import gives as parts.
-- A part that was read stays read.
create function public.save_menu_import_parts(p_import_id uuid, p_parts jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
begin
  select i.restaurant_id into v_restaurant_id
  from public.menu_imports i
  where i.id = p_import_id and i.status = 'processing'
  for update;
  if not found then
    return;
  end if;
  insert into public.menu_import_parts as p (
    import_id, restaurant_id, file_group, kind, position, sections, task, status, attempts, answer,
    error, model, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens
  )
  select p_import_id, v_restaurant_id, (x ->> 'file_group')::smallint, x ->> 'kind',
    (x ->> 'position')::smallint,
    array(select jsonb_array_elements_text(coalesce(x -> 'sections', '[]'))),
    coalesce(x -> 'task', '{}'), coalesce(x ->> 'status', 'waiting'),
    coalesce((x ->> 'attempts')::smallint, 0::smallint), nullif(x -> 'answer', 'null'::jsonb),
    x ->> 'error', x ->> 'model', coalesce((x ->> 'input_tokens')::int, 0),
    coalesce((x ->> 'cache_read_tokens')::int, 0), coalesce((x ->> 'cache_write_tokens')::int, 0),
    coalesce((x ->> 'output_tokens')::int, 0)
  from jsonb_array_elements(p_parts) x
  on conflict (import_id, file_group, kind, position) do update
  set sections = excluded.sections, task = excluded.task, status = excluded.status,
    attempts = excluded.attempts, answer = excluded.answer, error = excluded.error,
    model = excluded.model, input_tokens = excluded.input_tokens,
    cache_read_tokens = excluded.cache_read_tokens, cache_write_tokens = excluded.cache_write_tokens,
    output_tokens = excluded.output_tokens
  where p.status <> 'read';
end;
$$;

comment on function public.save_menu_import_parts(uuid, jsonb) is
  'Service role only (the menu reader). Keeps what was asked of Claude and what it answered.';

-- A name no other menu of the restaurant has: "Dinner", else "Dinner 2".
create function private.free_menu_name(p_restaurant_id uuid, p_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text := p_name;
  v_n int := 1;
begin
  while exists (
    select 1 from public.menus m
    where m.restaurant_id = p_restaurant_id and m.status <> 'archived' and lower(m.name) = lower(v_name)
  ) loop
    v_n := v_n + 1;
    v_name := rtrim(left(p_name, 59 - length(v_n::text))) || ' ' || v_n;
  end loop;
  return v_name;
end;
$$;

-- Writes the drafts and ends the import: their ids, or null when it had ended already.
-- p_result is MenuImportResult in the shared package. Its ids are the reader's.
create function public.finish_menu_import(
  p_import_id uuid, p_result jsonb, p_model text, p_cost_cents integer, p_duration_ms integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_import public.menu_imports;
  v_menu jsonb;
  v_menu_id uuid;
  v_ids uuid[] := '{}';
  v_review boolean;
begin
  select i.* into v_import from public.menu_imports i where i.id = p_import_id for update;
  if v_import.id is null or v_import.status <> 'processing' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('menus:' || v_import.restaurant_id, 0));

  for v_menu in select m.value from jsonb_array_elements(p_result -> 'menus') with ordinality m (value, n) order by m.n
  loop
    v_menu_id := (v_menu ->> 'id')::uuid;
    v_ids := v_ids || v_menu_id;
    insert into public.menus (id, restaurant_id, name, position, source_import_id)
    select v_menu_id, v_import.restaurant_id,
      private.free_menu_name(v_import.restaurant_id, v_menu ->> 'name'),
      coalesce(max(m.position) + 1, 0), v_import.id
    from public.menus m where m.restaurant_id = v_import.restaurant_id;

    insert into public.modifier_groups (
      id, restaurant_id, name, min_select, max_select, position, draft_menu_id
    )
    select (g.value ->> 'id')::uuid, v_import.restaurant_id, g.value ->> 'name',
      (g.value ->> 'min_select')::int, (g.value ->> 'max_select')::int, g.n, v_menu_id
    from jsonb_array_elements(v_menu -> 'choices') with ordinality g (value, n);
    insert into public.modifier_options (
      id, group_id, restaurant_id, name, price_delta_cents, position
    )
    select (o.value ->> 'id')::uuid, (g ->> 'id')::uuid, v_import.restaurant_id, o.value ->> 'name',
      (o.value ->> 'price_delta_cents')::int, o.n
    from jsonb_array_elements(v_menu -> 'choices') g
    cross join lateral jsonb_array_elements(g -> 'options') with ordinality o (value, n);

    insert into public.menu_sections (id, menu_id, restaurant_id, name, description, position)
    select (s.value ->> 'id')::uuid, v_menu_id, v_import.restaurant_id, s.value ->> 'name',
      s.value ->> 'description', s.n
    from jsonb_array_elements(v_menu -> 'sections') with ordinality s (value, n);
    insert into public.menu_items (
      id, section_id, restaurant_id, name, description, base_price_cents, badges, extras,
      ai_confidence, needs_review, review_reasons, position
    )
    select (d.value ->> 'id')::uuid, (s ->> 'id')::uuid, v_import.restaurant_id, d.value ->> 'name',
      d.value ->> 'description', (d.value ->> 'base_price_cents')::int,
      array(select jsonb_array_elements_text(d.value -> 'badges')), d.value -> 'extras',
      (d.value ->> 'ai_confidence')::numeric, jsonb_array_length(d.value -> 'review_reasons') > 0,
      array(select jsonb_array_elements_text(d.value -> 'review_reasons')), d.n
    from jsonb_array_elements(v_menu -> 'sections') s
    cross join lateral jsonb_array_elements(s -> 'items') with ordinality d (value, n);
    insert into public.item_variants (
      id, item_id, restaurant_id, name, price_cents, position, is_default
    )
    select (v.value ->> 'id')::uuid, (d ->> 'id')::uuid, v_import.restaurant_id, v.value ->> 'name',
      (v.value ->> 'price_cents')::int, v.n, v.n = 1
    from jsonb_array_elements(v_menu -> 'sections') s
    cross join lateral jsonb_array_elements(s -> 'items') d
    cross join lateral jsonb_array_elements(d -> 'variants') with ordinality v (value, n);
    insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
    select (d ->> 'id')::uuid, c.value::uuid, v_import.restaurant_id, c.n
    from jsonb_array_elements(v_menu -> 'sections') s
    cross join lateral jsonb_array_elements(s -> 'items') d
    cross join lateral jsonb_array_elements_text(d -> 'choice_ids') with ordinality c (value, n);
    -- Suggestions: nobody confirmed them, whatever the reader says.
    insert into public.item_tags (item_id, tag_code, restaurant_id, status, source)
    select (d ->> 'id')::uuid, t ->> 'code', v_import.restaurant_id,
      (t ->> 'status')::public.tag_status, 'ai'
    from jsonb_array_elements(v_menu -> 'sections') s
    cross join lateral jsonb_array_elements(s -> 'items') d
    cross join lateral jsonb_array_elements(d -> 'tags') t;
  end loop;

  select exists (
    select 1
    from public.menu_items d
    join public.menu_sections s on s.id = d.section_id
    where s.menu_id = any (v_ids) and d.needs_review
  ) into v_review;
  update public.menu_imports i
  set status = case when v_review then 'needs_review' else 'done' end::public.import_status,
    result = p_result,
    notes = array(select jsonb_array_elements_text(p_result -> 'notes')),
    model = p_model, cost_cents = p_cost_cents, duration_ms = p_duration_ms,
    input_tokens = used.input, output_tokens = used.output,
    error = null, lease_until = null, finished_at = now()
  from (
    select coalesce(sum(p.input_tokens + p.cache_read_tokens + p.cache_write_tokens), 0)::int as input,
      coalesce(sum(p.output_tokens), 0)::int as output
    from public.menu_import_parts p where p.import_id = p_import_id
  ) used
  where i.id = v_import.id;
  -- The drafts hold it all now.
  delete from public.menu_import_parts p where p.import_id = v_import.id;
  return to_jsonb(v_ids);
end;
$$;

comment on function public.finish_menu_import(uuid, jsonb, text, integer, integer) is
  'Service role only (the menu reader). Writes what was read as drafts, its tags unconfirmed, and ends the import.';

-- p_error is one of MENU_IMPORT_ERRORS in the shared package. What was read stays, for a retry.
create function public.fail_menu_import(
  p_import_id uuid, p_error text, p_model text, p_cost_cents integer, p_duration_ms integer
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.menu_imports i
  set status = 'failed', error = p_error, model = p_model, cost_cents = p_cost_cents,
    duration_ms = p_duration_ms, lease_until = null, finished_at = now()
  where i.id = p_import_id and i.status = 'processing'
$$;

comment on function public.fail_menu_import(uuid, text, text, integer, integer) is
  'Service role only (the menu reader). Ends an import that could not be read.';

-- The daily job: files are kept for 30 days, then deleted. It deletes them in storage first and then
-- says so here, so a day that goes wrong is made good on the next.
create function public.old_menu_import_files()
returns table (import_id uuid, files text[])
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.files
  from public.menu_imports i
  where i.files_deleted_at is null and i.created_at < now() - interval '30 days'
  order by i.created_at
  limit 50
$$;

comment on function public.old_menu_import_files() is
  'Service role only (the daily job). Imports over 30 days old whose files are still in storage.';

create function public.forget_menu_import_files(p_import_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.menu_import_parts p where p.import_id = any (p_import_ids);
  update public.menu_imports i
  set files_deleted_at = now(), lease_until = null,
    status = case when i.status in ('queued', 'processing') then 'failed' else i.status end,
    error = case when i.status in ('queued', 'processing') then 'unreadable' else i.error end
  where i.id = any (p_import_ids) and i.created_at < now() - interval '30 days';
end;
$$;

comment on function public.forget_menu_import_files(uuid[]) is
  'Service role only (the daily job). Says that the files of old imports are deleted.';

-- ---------------------------------------------------------------------------------------------
-- The editor: where a draft came from, and why a dish needs a look
-- ---------------------------------------------------------------------------------------------

create or replace function private.draft_menu_json(p_menu public.menus)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_menu.id,
    'restaurant_id', p_menu.restaurant_id,
    'name', p_menu.name,
    'live_menu_id', p_menu.draft_of,
    'import_id', p_menu.source_import_id,
    'updated_at', p_menu.updated_at,
    'sections', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'description', s.description,
          'availability_id', s.availability_id,
          'items', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', i.id,
                'live_item_id', i.origin_id,
                'name', i.name,
                'description', i.description,
                'base_price_cents', i.base_price_cents,
                'photo_path', i.photo_path,
                'is_available', coalesce(live.is_available, i.is_available),
                'sold_out_until', case
                  when live.id is null then i.sold_out_until else live.sold_out_until
                end,
                'badges', to_jsonb(i.badges),
                'extras', i.extras,
                'needs_review', i.needs_review,
                'review_reasons', to_jsonb(
                  case when i.needs_review then i.review_reasons else '{}'::text[] end
                ),
                'ai_confidence', i.ai_confidence,
                'variants', coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', v.id, 'name', v.name, 'price_cents', v.price_cents,
                      'is_default', v.is_default
                    ) order by v.position, v.name
                  )
                  from public.item_variants v
                  where v.item_id = i.id
                ), '[]'::jsonb),
                'choice_ids', coalesce((
                  select jsonb_agg(l.group_id order by l.position, g.name)
                  from public.item_modifier_groups l
                  join public.modifier_groups g on g.id = l.group_id
                  where l.item_id = i.id
                ), '[]'::jsonb),
                'tags', coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      'code', t.code, 'kind', t.kind, 'status', it.status, 'source', it.source,
                      'confirmed', it.confirmed_at is not null
                    ) order by t.position
                  )
                  from public.item_tags it
                  join public.tags t on t.code = it.tag_code
                  where it.item_id = i.id
                ), '[]'::jsonb)
              ) order by i.position, i.name
            )
            from public.menu_items i
            left join public.menu_items live on live.id = i.origin_id
            where i.section_id = s.id
          ), '[]'::jsonb)
        ) order by s.position, s.name
      )
      from public.menu_sections s
      where s.menu_id = p_menu.id
    ), '[]'::jsonb),
    'choices', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'name', g.name,
          'min_select', g.min_select,
          'max_select', g.max_select,
          'free_quantity', g.free_quantity,
          'options', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', o.id, 'name', o.name, 'price_delta_cents', o.price_delta_cents,
                'is_default', o.is_default, 'is_available', o.is_available
              ) order by o.position, o.name
            )
            from public.modifier_options o
            where o.group_id = g.id
          ), '[]'::jsonb)
        ) order by g.position, g.name
      )
      from public.modifier_groups g
      where g.draft_menu_id = p_menu.id
        or exists (
          select 1
          from public.item_modifier_groups l
          join public.menu_items i on i.id = l.item_id
          join public.menu_sections s on s.id = i.section_id
          where l.group_id = g.id and s.menu_id = p_menu.id
        )
    ), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.free_menu_name(uuid, text)
  from public, anon, authenticated, service_role;

revoke all on function public.start_menu_import(uuid, uuid, jsonb) from public, anon, service_role;
revoke all on function public.get_menu_import(uuid) from public, anon, service_role;
revoke all on function public.retry_menu_import(uuid) from public, anon, service_role;
revoke all on function public.lease_menu_import(uuid) from public, anon, authenticated;
revoke all on function public.hold_menu_import(uuid) from public, anon, authenticated;
revoke all on function public.release_menu_import(uuid) from public, anon, authenticated;
revoke all on function public.save_menu_import_parts(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.finish_menu_import(uuid, jsonb, text, integer, integer)
  from public, anon, authenticated;
revoke all on function public.fail_menu_import(uuid, text, text, integer, integer)
  from public, anon, authenticated;
revoke all on function public.old_menu_import_files() from public, anon, authenticated;
revoke all on function public.forget_menu_import_files(uuid[]) from public, anon, authenticated;

grant execute on function public.start_menu_import(uuid, uuid, jsonb) to authenticated;
grant execute on function public.get_menu_import(uuid) to authenticated;
grant execute on function public.retry_menu_import(uuid) to authenticated;
grant execute on function public.lease_menu_import(uuid) to service_role;
grant execute on function public.hold_menu_import(uuid) to service_role;
grant execute on function public.release_menu_import(uuid) to service_role;
grant execute on function public.save_menu_import_parts(uuid, jsonb) to service_role;
grant execute on function public.finish_menu_import(uuid, jsonb, text, integer, integer)
  to service_role;
grant execute on function public.fail_menu_import(uuid, text, text, integer, integer)
  to service_role;
grant execute on function public.old_menu_import_files() to service_role;
grant execute on function public.forget_menu_import_files(uuid[]) to service_role;
