-- W9, first part: tables and their QR codes, the first welcome gift, and opening a restaurant
-- (build plan W9, design brief C1 step 4 and C4). See docs/DATA_MODEL.md, "Opening a restaurant".
--
-- * get_opening(restaurant) is everything these pages show: what is done, the gift, the tables with
--   their codes, and the code for the whole restaurant.
-- * A table gets its code when it is added, and keeps it: a sheet that is already printed goes on
--   working after the table is renamed, or taken away and added again.
-- * open_restaurant() is the only way a draft becomes live. The status has no client grant.

-- ---------------------------------------------------------------------------------------------
-- Columns and limits
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants add column opened_at timestamptz;

comment on column public.restaurants.opened_at is
  'When guests could first see the restaurant (open_restaurant). Pausing does not change it.';

-- The ones open today opened some time ago; when they were made is the closest there is.
update public.restaurants set opened_at = created_at where status <> 'draft';

-- MAX_TABLES in the shared package.
create function private.max_tables()
returns integer
language sql
immutable
set search_path = ''
as $$ select 200 $$;

-- A table's name as it is stored, or null when it cannot be one.
create function private.table_label(p_label text)
returns text
language sql
immutable
set search_path = ''
as $$
  select v.label
  from (select btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g')) as label) v
  where length(v.label) between 1 and 30 and v.label !~ '[[:cntrl:]]'
$$;

-- ---------------------------------------------------------------------------------------------
-- What the pages show
-- ---------------------------------------------------------------------------------------------

-- What a restaurant still needs before it can open: OpeningNeed in the shared package.
create function private.opening_needs(p_restaurant public.restaurants)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when p_restaurant.city is null or p_restaurant.region is null
      or jsonb_array_length(p_restaurant.hours) = 0 then 'details' end,
    case when not exists (
      select 1
      from public.menus m
      join public.menu_sections s on s.menu_id = m.id and s.restaurant_id = m.restaurant_id
      join public.menu_items i on i.section_id = s.id and i.restaurant_id = s.restaurant_id
      where m.restaurant_id = p_restaurant.id and m.status = 'published'
    ) then 'menu' end
  ], null)
$$;

create function private.opening_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.status,
    'opened_at', r.opened_at,
    'currency', r.currency,
    'needs', to_jsonb(private.opening_needs(r)),
    'has_draft_menu', exists (
      select 1 from public.menus m where m.restaurant_id = r.id and m.status = 'draft'
    ),
    'gift', (
      select jsonb_build_object(
        'id', o.id,
        'title', o.title,
        'description', o.reward_description,
        'min_spend_cents', o.min_spend_cents,
        'dine_in_only', o.dine_in_only,
        'expiry_days', o.expiry_days
      )
      from public.offers o
      where o.restaurant_id = r.id and o.kind = 'welcome' and o.active
    ),
    'tables', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id, 'label', t.label, 'code', q.code, 'scan_count', coalesce(q.scan_count, 0)
        ) order by t.position, t.label, t.id
      )
      from public.dining_tables t
      left join lateral (
        select c.code, c.scan_count
        from public.qr_codes c
        where c.table_id = t.id
        order by c.created_at, c.id
        limit 1
      ) q on true
      where t.restaurant_id = r.id and t.active
    ), '[]'::jsonb),
    'counter', (
      select jsonb_build_object('code', c.code, 'scan_count', c.scan_count)
      from public.qr_codes c
      where c.restaurant_id = r.id and c.kind = 'counter'
      order by c.created_at, c.id
      limit 1
    )
  )
  from public.restaurants r
  where r.id = p_restaurant_id
$$;

create function private.opening_refusal(p_error text)
returns jsonb
language sql
immutable
set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;

create function private.opening_saved(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$ select jsonb_build_object('ok', true, 'opening', private.opening_json(p_restaurant_id)) $$;

-- RestaurantOpening in the shared package.
create function public.get_opening(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return private.opening_json(p_restaurant_id);
end;
$$;

comment on function public.get_opening(uuid) is
  'What a restaurant needs before it opens, its welcome gift, its tables with their QR codes, and the code for the whole restaurant. For its owner and managers.';

-- ---------------------------------------------------------------------------------------------
-- Tables and codes
-- ---------------------------------------------------------------------------------------------

-- Adds the tables that are not there yet, each with its code, in the order given. One that was
-- taken away comes back with the code it had. Sending the same names again changes nothing.
-- { ok: true, opening } or { ok: false, error: 'too_many' }.
create function public.add_tables(p_restaurant_id uuid, p_labels text[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_labels text[];
  v_next integer;
begin
  perform private.require_member(p_restaurant_id);
  if p_labels is null or cardinality(p_labels) not between 1 and private.max_tables()
    or exists (select 1 from unnest(p_labels) l where private.table_label(l) is null)
  then
    raise exception 'A table''s name has 1 to 30 characters, and there are 1 to % of them',
      private.max_tables() using errcode = '22023';
  end if;

  -- One at a time for each restaurant, so that the limit holds and no name is there twice.
  perform pg_advisory_xact_lock(hashtextextended('tables:' || p_restaurant_id, 0));

  -- Each name once, case aside, where it first comes.
  select array_agg(one.label order by one.place) into v_labels
  from (
    select distinct on (lower(private.table_label(l.label)))
      private.table_label(l.label) as label, l.place
    from unnest(p_labels) with ordinality as l (label, place)
    order by lower(private.table_label(l.label)), l.place
  ) one;

  if (
    select count(*) from public.dining_tables t
    where t.restaurant_id = p_restaurant_id and t.active
      and lower(btrim(t.label)) <> all (select lower(l) from unnest(v_labels) l)
  ) + cardinality(v_labels) > private.max_tables() then
    return private.opening_refusal('too_many');
  end if;

  select coalesce(max(t.position) + 1, 0) into v_next
  from public.dining_tables t
  where t.restaurant_id = p_restaurant_id;

  -- Back again, under the name as it is typed now.
  update public.dining_tables t
  set active = true, label = l.label, position = v_next + l.place::int
  from (
    select distinct on (lower(btrim(gone.label))) gone.id, wanted.label, wanted.place
    from unnest(v_labels) with ordinality as wanted (label, place)
    join public.dining_tables gone
      on gone.restaurant_id = p_restaurant_id and lower(btrim(gone.label)) = lower(wanted.label)
    where not exists (
      select 1 from public.dining_tables here
      where here.restaurant_id = p_restaurant_id and here.active
        and lower(btrim(here.label)) = lower(wanted.label)
    )
    order by lower(btrim(gone.label)), gone.created_at, gone.id
  ) l
  where t.id = l.id;

  insert into public.dining_tables (restaurant_id, label, position)
  select p_restaurant_id, l.label, v_next + l.place::int
  from unnest(v_labels) with ordinality as l (label, place)
  where not exists (
    select 1 from public.dining_tables t
    where t.restaurant_id = p_restaurant_id and lower(btrim(t.label)) = lower(l.label)
  );

  -- A code for each table without one, whoever made the table.
  insert into public.qr_codes (restaurant_id, table_id, kind)
  select t.restaurant_id, t.id, 'table'
  from public.dining_tables t
  where t.restaurant_id = p_restaurant_id and t.active
    and not exists (select 1 from public.qr_codes q where q.table_id = t.id);

  return private.opening_saved(p_restaurant_id);
end;
$$;

comment on function public.add_tables(uuid, text[]) is
  'Adds tables by name, each with its own QR code. Names already there are left alone; a table taken away before comes back with its old code.';

-- { ok: true, opening } or { ok: false, error } with 'not_found' or 'name_taken'.
create function public.rename_table(p_table_id uuid, p_label text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_label text := private.table_label(p_label);
  v_restaurant_id uuid;
begin
  select t.restaurant_id into v_restaurant_id
  from public.dining_tables t
  where t.id = p_table_id and t.active
    and not private.is_anonymous_session() and private.is_member(t.restaurant_id);
  if not found then
    return private.opening_refusal('not_found');
  end if;
  if v_label is null then
    raise exception 'A table''s name has 1 to 30 characters' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tables:' || v_restaurant_id, 0));

  if exists (
    select 1 from public.dining_tables t
    where t.restaurant_id = v_restaurant_id and t.id <> p_table_id and t.active
      and lower(btrim(t.label)) = lower(v_label)
  ) then
    return private.opening_refusal('name_taken');
  end if;
  -- A table taken away gives up its name: its own code is found again only under that name.
  update public.dining_tables t
  set label = left(t.label, 21) || ' ' || left(t.id::text, 8)
  where t.restaurant_id = v_restaurant_id and t.id <> p_table_id and not t.active
    and lower(btrim(t.label)) = lower(v_label);
  update public.dining_tables t set label = v_label where t.id = p_table_id;
  return private.opening_saved(v_restaurant_id);
end;
$$;

comment on function public.rename_table(uuid, text) is
  'Renames a table. Its QR code stays the same, so a printed one shows the new name.';

-- Taking a table away: its code stops working, and its orders keep the name they had. Doing it
-- twice is fine. { ok: true, opening } or { ok: false, error: 'not_found' }.
create function public.remove_table(p_table_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
begin
  update public.dining_tables t
  set active = false
  where t.id = p_table_id
    and not private.is_anonymous_session() and private.is_member(t.restaurant_id)
  returning t.restaurant_id into v_restaurant_id;
  if not found then
    return private.opening_refusal('not_found');
  end if;
  return private.opening_saved(v_restaurant_id);
end;
$$;

comment on function public.remove_table(uuid) is
  'Takes a table away. Its QR code stops working until a table with the same name is added again.';

-- One code for the whole restaurant: the counter, the door, or a place without table service.
create function public.add_counter_code(p_restaurant_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  perform pg_advisory_xact_lock(hashtextextended('tables:' || p_restaurant_id, 0));
  insert into public.qr_codes (restaurant_id, kind)
  select p_restaurant_id, 'counter'
  where not exists (
    select 1 from public.qr_codes q
    where q.restaurant_id = p_restaurant_id and q.kind = 'counter'
  );
  return private.opening_saved(p_restaurant_id);
end;
$$;

comment on function public.add_counter_code(uuid) is
  'The QR code for the whole restaurant, made the first time it is asked for.';

-- ---------------------------------------------------------------------------------------------
-- The welcome gift
-- ---------------------------------------------------------------------------------------------

-- The gift a first-time guest gets. Changing it never changes a gift somebody already has (each
-- keeps its words and rules). p_gift: { title, description, min_spend_cents, dine_in_only,
-- expiry_days }; the title is used only when there is no gift yet.
create function public.save_welcome_gift(p_restaurant_id uuid, p_gift jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_description text := btrim(regexp_replace(coalesce(p_gift ->> 'description', ''), '\s+', ' ', 'g'));
  v_title text := btrim(regexp_replace(coalesce(p_gift ->> 'title', ''), '\s+', ' ', 'g'));
  v_min_spend integer := (p_gift ->> 'min_spend_cents')::integer;
  v_dine_in_only boolean := coalesce((p_gift ->> 'dine_in_only')::boolean, false);
  v_expiry_days integer := (p_gift ->> 'expiry_days')::integer;
begin
  perform private.require_member(p_restaurant_id);
  if length(v_description) not between 1 and 120 or v_description ~ '[[:cntrl:]]'
    or length(v_title) not between 1 and 80 or v_title ~ '[[:cntrl:]]'
    or v_expiry_days is null or v_expiry_days not between 1 and 365
    or v_min_spend not between 1 and 500000
  then
    raise exception 'The gift has a title, up to 120 characters, 1 to 365 days and a spend up to $5,000'
      using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('welcome_gift:' || p_restaurant_id, 0));

  update public.offers o
  set reward_description = v_description, min_spend_cents = v_min_spend,
    dine_in_only = v_dine_in_only, expiry_days = v_expiry_days
  where o.restaurant_id = p_restaurant_id and o.kind = 'welcome' and o.active;
  if not found then
    insert into public.offers (
      restaurant_id, kind, title, reward_description, min_spend_cents, dine_in_only, expiry_days
    ) values (
      p_restaurant_id, 'welcome', v_title, v_description, v_min_spend, v_dine_in_only, v_expiry_days
    );
  end if;
  return private.opening_saved(p_restaurant_id);
end;
$$;

comment on function public.save_welcome_gift(uuid, jsonb) is
  'The gift first-time guests of a restaurant get. Gifts already given keep their own words and rules.';

-- ---------------------------------------------------------------------------------------------
-- Opening
-- ---------------------------------------------------------------------------------------------

-- The owner opens the restaurant: guests can find it, see its menu, claim its gift and order.
-- { ok: true, opening }, also when it is open already, or { ok: false, error } with 'owner_only'
-- (a manager) or 'not_ready' and what it needs.
create function public.open_restaurant(p_restaurant_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants;
  v_needs text[];
begin
  perform private.require_member(p_restaurant_id);
  if not private.is_member(p_restaurant_id, array['owner']::public.member_role[]) then
    return private.opening_refusal('owner_only');
  end if;
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id for update;
  if v_restaurant.status <> 'live' then
    v_needs := private.opening_needs(v_restaurant);
    if cardinality(v_needs) > 0 then
      return private.opening_refusal('not_ready') || jsonb_build_object('needs', to_jsonb(v_needs));
    end if;
    update public.restaurants r
    set status = 'live', opened_at = coalesce(r.opened_at, now())
    where r.id = p_restaurant_id;
    perform private.audit(
      p_restaurant_id, 'restaurant.opened', 'restaurants', p_restaurant_id,
      jsonb_build_object('from', v_restaurant.status)
    );
  end if;
  return private.opening_saved(p_restaurant_id);
end;
$$;

comment on function public.open_restaurant(uuid) is
  'Opens a restaurant to guests once its details and a menu are there. For its owner.';

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.max_tables() from public, anon, authenticated, service_role;
revoke all on function private.table_label(text) from public, anon, authenticated, service_role;
revoke all on function private.opening_needs(public.restaurants)
  from public, anon, authenticated, service_role;
revoke all on function private.opening_json(uuid) from public, anon, authenticated, service_role;
revoke all on function private.opening_refusal(text) from public, anon, authenticated, service_role;
revoke all on function private.opening_saved(uuid) from public, anon, authenticated, service_role;

revoke all on function public.get_opening(uuid) from public, anon, authenticated, service_role;
revoke all on function public.add_tables(uuid, text[]) from public, anon, authenticated, service_role;
revoke all on function public.rename_table(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.remove_table(uuid) from public, anon, authenticated, service_role;
revoke all on function public.add_counter_code(uuid) from public, anon, authenticated, service_role;
revoke all on function public.save_welcome_gift(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.open_restaurant(uuid) from public, anon, authenticated, service_role;

grant execute on function public.get_opening(uuid) to authenticated;
grant execute on function public.add_tables(uuid, text[]) to authenticated;
grant execute on function public.rename_table(uuid, text) to authenticated;
grant execute on function public.remove_table(uuid) to authenticated;
grant execute on function public.add_counter_code(uuid) to authenticated;
grant execute on function public.save_welcome_gift(uuid, jsonb) to authenticated;
grant execute on function public.open_restaurant(uuid) to authenticated;
