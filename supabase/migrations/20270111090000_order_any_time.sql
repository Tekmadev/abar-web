-- Ordering at any time on a test restaurant (Shajeed, 2026-12-27): the Abar team tries orders at
-- night too, when a restaurant with real opening hours is closed. See docs/DATA_MODEL.md, "Test
-- restaurants".
--
-- * private.test_restaurants: the restaurants that are only for trying things out. The team marks
--   them by hand (docs/RUNBOOK.md); no owner can. Each has a switch, off at first.
-- * With the switch on, opening hours and the times of a part of the menu stop no order, alone or
--   in a group, and guests are not told them either: the profile comes without hours, as for a
--   restaurant that has not entered any, and the menu's sections without times. So the website and
--   every app version already installed follow it.
-- * Every other restaurant works as before, and nobody can switch this on for it.

-- ---------------------------------------------------------------------------------------------
-- private.test_restaurants
-- ---------------------------------------------------------------------------------------------

create table private.test_restaurants (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  order_any_time boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table private.test_restaurants is
  'Restaurants only for trying things out. order_any_time: opening hours stop no orders there.';

alter table private.test_restaurants enable row level security;
revoke all on private.test_restaurants from public, anon, authenticated, service_role;

-- The ones there are, which say so in their name.
insert into private.test_restaurants (restaurant_id)
select r.id from public.restaurants r where r.name ~* '\(test\)\s*$' and r.deleted_at is null;

create function private.order_any_time(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.test_restaurants t
    where t.restaurant_id = p_restaurant_id and t.order_any_time
  )
$$;

comment on function private.order_any_time(uuid) is
  'Whether this is a test restaurant where orders go through whatever the time is.';

-- A menu's sections, each as if it were served all day.
create function private.without_times(p_sections jsonb)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(s.section || '{"availability": null}'::jsonb order by s.place), '[]'::jsonb
  )
  from jsonb_array_elements(p_sections) with ordinality as s (section, place)
$$;

-- ---------------------------------------------------------------------------------------------
-- What stops an order
-- ---------------------------------------------------------------------------------------------

-- As before, except that a test restaurant can be open at any time.
create or replace function private.order_refusal(p_restaurant public.restaurants, p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_local timestamp;
begin
  if p_restaurant.id is null or p_restaurant.status <> 'live' then
    return 'restaurant_unavailable';
  end if;
  if p_restaurant.ordering_mode = 'loyalty_only' then
    return 'ordering_off';
  end if;
  v_local := now() at time zone p_restaurant.timezone;
  if not private.is_open_at(
    p_restaurant.hours,
    extract(dow from v_local)::int,
    extract(hour from v_local)::int * 60 + extract(minute from v_local)::int
  ) and not private.order_any_time(p_restaurant.id) then
    return 'restaurant_closed';
  end if;
  -- At most 5 orders in 10 minutes per account: plenty for a table, not for a script.
  if (
    select count(*) from public.orders o
    where o.user_id = p_user_id and o.created_at > now() - interval '10 minutes'
  ) >= 5 then
    return 'too_many_orders';
  end if;
  return null;
end;
$$;

-- As before, except that on a test restaurant no dish has to wait for its time of day.
create or replace function private.price_order_lines(p_restaurant public.restaurants, p_lines jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Same as MAX_PRICE_CENTS and MAX_SUBTOTAL_CENTS in packages/shared/src/constants.ts.
  c_max_price constant bigint := 10000000;
  c_max_subtotal constant bigint := 100000000;
  v_local timestamp := now() at time zone p_restaurant.timezone;
  v_day int := extract(dow from v_local)::int;
  v_minutes int := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_line jsonb;
  v_index int;
  v_issues jsonb := '[]';
  v_line_issues jsonb;
  v_priced jsonb := '[]';
  v_subtotal bigint := 0;
  v_too_large boolean := false;
  v_item record;
  v_item_id uuid;
  v_variant_id uuid;
  v_variant public.item_variants;
  v_base bigint;
  v_variant_snapshot jsonb;
  v_quantity int;
  v_line_notes text;
  v_option_id uuid;
  v_option public.modifier_options;
  v_seen uuid[];
  v_picked uuid[];
  v_group public.modifier_groups;
  v_groups uuid[];
  v_count int;
  v_free_left int;
  v_free boolean;
  v_charged bigint;
  v_snapshots jsonb;
  v_unit bigint;
begin
  for v_line, v_index in
    select l, (n - 1)::int from jsonb_array_elements(p_lines) with ordinality as e (l, n) order by n
  loop
    v_item_id := (v_line ->> 'itemId')::uuid;
    v_variant_id := nullif(v_line ->> 'variantId', '')::uuid;
    v_quantity := (v_line ->> 'quantity')::int;
    v_line_notes := nullif(btrim(v_line ->> 'notes'), '');
    v_line_issues := '[]';

    select i.id, i.name, i.base_price_cents, i.is_available, i.sold_out_until,
      s.name as section_name, w.days, w.start_time, w.end_time
    into v_item
    from public.menu_items i
    join public.menu_sections s on s.id = i.section_id
    join public.menus m on m.id = s.menu_id
    left join public.availability_windows w on w.id = s.availability_id
    where i.id = v_item_id and i.restaurant_id = p_restaurant.id and m.status = 'published';

    if v_item.id is null then
      v_issues := v_issues || jsonb_build_object('line', v_index, 'code', 'item_not_found');
      continue;
    end if;
    if not v_item.is_available then
      v_issues := v_issues || jsonb_build_object('line', v_index, 'code', 'item_unavailable');
      continue;
    end if;
    if v_item.sold_out_until is not null and v_item.sold_out_until > now() then
      v_issues := v_issues || jsonb_build_object(
        'line', v_index, 'code', 'item_sold_out', 'until', v_item.sold_out_until
      );
      continue;
    end if;
    if v_item.start_time is not null and not private.in_weekly_window(
      v_day, v_minutes, v_item.days::int[],
      extract(hour from v_item.start_time)::int * 60 + extract(minute from v_item.start_time)::int,
      extract(hour from v_item.end_time)::int * 60 + extract(minute from v_item.end_time)::int
    ) and not private.order_any_time(p_restaurant.id) then
      v_issues := v_issues || jsonb_build_object(
        'line', v_index, 'code', 'not_available_now', 'section', v_item.section_name
      );
      continue;
    end if;

    -- The base price: the variant's, or the item's own when it has no variants.
    v_base := null;
    v_variant_snapshot := null;
    if exists (select 1 from public.item_variants v where v.item_id = v_item.id) then
      if v_variant_id is null then
        v_line_issues := v_line_issues || jsonb_build_object('line', v_index, 'code', 'variant_required');
      else
        select v.* into v_variant from public.item_variants v
        where v.id = v_variant_id and v.item_id = v_item.id;
        if v_variant.id is null then
          v_line_issues := v_line_issues || jsonb_build_object('line', v_index, 'code', 'variant_not_found');
        else
          v_base := v_variant.price_cents;
          v_variant_snapshot := jsonb_build_object(
            'id', v_variant.id, 'name', v_variant.name, 'price_cents', v_variant.price_cents
          );
        end if;
      end if;
    elsif v_variant_id is not null then
      v_line_issues := v_line_issues || jsonb_build_object('line', v_index, 'code', 'variant_not_allowed');
    elsif v_item.base_price_cents is null then
      v_line_issues := v_line_issues || jsonb_build_object('line', v_index, 'code', 'price_missing');
    else
      v_base := v_item.base_price_cents;
    end if;

    -- Modifiers, as resolveModifiers() in packages/shared/src/rules/modifiers.ts: each pick once,
    -- from one of the item's groups and available; each group within its min and max; the first
    -- free_quantity picks of a group that cost extra are free.
    v_groups := array(
      select g.id
      from public.item_modifier_groups img
      join public.modifier_groups g on g.id = img.group_id
      where img.item_id = v_item.id
      order by img.position, g.position, g.name
    );
    v_seen := '{}';
    v_picked := '{}';
    for v_option_id in
      select (o #>> '{}')::uuid
      from jsonb_array_elements(v_line -> 'optionIds') with ordinality as e (o, n)
      order by n
    loop
      if v_option_id = any (v_seen) then
        v_line_issues := v_line_issues || jsonb_build_object(
          'line', v_index, 'code', 'option_duplicate', 'optionId', v_option_id
        );
        continue;
      end if;
      v_seen := v_seen || v_option_id;
      select mo.* into v_option from public.modifier_options mo
      where mo.id = v_option_id and mo.group_id = any (v_groups);
      if v_option.id is null then
        v_line_issues := v_line_issues || jsonb_build_object(
          'line', v_index, 'code', 'option_not_found', 'optionId', v_option_id
        );
        continue;
      end if;
      if not v_option.is_available then
        v_line_issues := v_line_issues || jsonb_build_object(
          'line', v_index, 'code', 'option_unavailable', 'optionId', v_option_id,
          'groupId', v_option.group_id
        );
        continue;
      end if;
      v_picked := v_picked || v_option_id;
    end loop;

    v_charged := 0;
    v_snapshots := '[]';
    for v_group in
      select g.* from unnest(v_groups) with ordinality as u (id, n)
      join public.modifier_groups g on g.id = u.id
      order by u.n
    loop
      select count(*)::int into v_count from public.modifier_options mo
      where mo.id = any (v_picked) and mo.group_id = v_group.id;
      if v_count < v_group.min_select then
        v_line_issues := v_line_issues || jsonb_build_object(
          'line', v_index, 'code', 'too_few_options', 'groupId', v_group.id,
          'min', v_group.min_select, 'selected', v_count
        );
      end if;
      if v_group.max_select is not null and v_count > v_group.max_select then
        v_line_issues := v_line_issues || jsonb_build_object(
          'line', v_index, 'code', 'too_many_options', 'groupId', v_group.id,
          'max', v_group.max_select, 'selected', v_count
        );
      end if;
      v_free_left := v_group.free_quantity;
      for v_option in
        select mo.* from unnest(v_picked) with ordinality as p (id, n)
        join public.modifier_options mo on mo.id = p.id
        where mo.group_id = v_group.id
        order by p.n
      loop
        v_free := v_free_left > 0 and v_option.price_delta_cents > 0;
        if v_free then
          v_free_left := v_free_left - 1;
        end if;
        v_charged := v_charged + case when v_free then 0 else v_option.price_delta_cents end;
        v_snapshots := v_snapshots || jsonb_build_object(
          'group_id', v_group.id,
          'group', v_group.name,
          'option_id', v_option.id,
          'name', v_option.name,
          'price_delta_cents', v_option.price_delta_cents,
          'free', v_free
        );
      end loop;
    end loop;

    if v_base is null or jsonb_array_length(v_line_issues) > 0 then
      v_issues := v_issues || v_line_issues;
      continue;
    end if;

    v_unit := v_base + v_charged;
    if v_unit < 0 then
      v_issues := v_issues || jsonb_build_object('line', v_index, 'code', 'negative_price');
      continue;
    end if;
    if v_unit > c_max_price then
      v_too_large := true;
    end if;

    v_subtotal := v_subtotal + v_unit * v_quantity;
    v_priced := v_priced || jsonb_build_object(
      'item_id', v_item.id,
      'name_snapshot', v_item.name,
      'variant_snapshot', v_variant_snapshot,
      'modifiers_snapshot', v_snapshots,
      'quantity', v_quantity,
      'unit_price_cents', v_unit,
      'line_total_cents', v_unit * v_quantity,
      'notes', v_line_notes,
      'position', v_index
    );
  end loop;

  if jsonb_array_length(v_issues) = 0 and (v_too_large or v_subtotal > c_max_subtotal) then
    v_issues := v_issues || jsonb_build_object('line', -1, 'code', 'subtotal_too_large');
  end if;
  return jsonb_build_object('issues', v_issues, 'lines', v_priced, 'subtotal_cents', v_subtotal);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What guests are told
-- ---------------------------------------------------------------------------------------------

-- As before, without the hours while they do not count.
create or replace function public.get_restaurant_profile(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  status public.restaurant_status,
  cuisine text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  hours jsonb,
  timezone text,
  city text,
  region text,
  ordering_mode public.ordering_mode,
  external_order_url text,
  google_review_url text,
  currency text,
  welcome_offer jsonb,
  menu_chat boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id, r.slug, r.name, r.status, r.cuisine, r.logo_path, r.theme, r.page_theme,
    case when private.order_any_time(r.id) then '[]'::jsonb else r.hours end,
    r.timezone, r.city, r.region, r.ordering_mode, r.external_order_url, r.google_review_url,
    r.currency,
    (
      select jsonb_build_object(
        'id', o.id,
        'title', o.title,
        'reward_description', o.reward_description,
        'min_spend_cents', o.min_spend_cents,
        'dine_in_only', o.dine_in_only,
        'valid_days', o.valid_days,
        'valid_start_time', o.valid_start_time,
        'valid_end_time', o.valid_end_time,
        'expiry_days', o.expiry_days
      )
      from public.offers o
      where o.restaurant_id = r.id
        and o.kind = 'welcome'
        and o.active
        and (o.starts_at is null or o.starts_at <= now())
        and (o.ends_at is null or o.ends_at > now())
    ) as welcome_offer,
    r.status = 'live' and private.has_feature(r.id, 'ai_menu_chat') as menu_chat
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

-- As before, without the times of its sections while they do not count.
create or replace function public.get_published_menu(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'restaurant_id', r.id,
    'currency', r.currency,
    'timezone', r.timezone,
    'menus', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'version', m.version,
          'published_at', m.published_at,
          'sections', case
            when private.order_any_time(r.id)
              then private.without_times(private.menu_sections_json(m.id))
            else private.menu_sections_json(m.id)
          end
        ) order by m.position, m.name
      )
      from public.menus m
      where m.restaurant_id = r.id and m.status = 'published'
    ), '[]'::jsonb)
  )
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

-- ---------------------------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------------------------

-- As before, with `order_any_time`: null for a restaurant that has no such switch.
create or replace function private.settings_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.status,
    'timezone', r.timezone,
    'server_time', now(),
    'can_take_orders', private.region_takes_orders(r.region),
    'takes_orders', r.ordering_mode <> 'loyalty_only',
    'order_url', r.external_order_url,
    'order_any_time', (
      select t.order_any_time from private.test_restaurants t where t.restaurant_id = r.id
    ),
    'screens', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', d.id, 'label', d.label, 'paired_at', d.created_at, 'last_seen_at', d.last_seen_at
        ) order by d.created_at, d.id
      )
      from public.devices d
      where d.restaurant_id = r.id and d.revoked_at is null and d.auth_user_id is not null
    ), '[]'::jsonb),
    -- What deleting it would take from its guests.
    'guests', (select count(*) from public.guest_restaurants gr where gr.restaurant_id = r.id),
    'waiting_rewards', (
      select count(*) from public.rewards w
      where w.restaurant_id = r.id and w.status = 'active' and w.expires_at > now()
    )
  )
  from public.restaurants r
  where r.id = p_restaurant_id
$$;

create function public.set_order_any_time(p_restaurant_id uuid, p_on boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_was boolean;
begin
  perform private.require_member(p_restaurant_id);
  if p_on is null then
    raise exception 'p_on is required' using errcode = '22023';
  end if;
  select t.order_any_time into v_was
  from private.test_restaurants t
  where t.restaurant_id = p_restaurant_id
  for update;
  if not found then
    return private.settings_refusal('not_found');
  end if;
  if v_was <> p_on then
    update private.test_restaurants t set order_any_time = p_on
    where t.restaurant_id = p_restaurant_id;
    perform private.audit(
      p_restaurant_id, 'restaurant.order_any_time_changed', 'restaurants', p_restaurant_id,
      jsonb_build_object('on', p_on)
    );
  end if;
  return private.settings_saved(p_restaurant_id);
end;
$$;

comment on function public.set_order_any_time(uuid, boolean) is
  'Whether a test restaurant takes orders outside its opening hours too. For its members; refused (not_found) for every other restaurant.';

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.order_any_time(uuid) from public, anon, authenticated, service_role;
revoke all on function private.without_times(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.set_order_any_time(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.set_order_any_time(uuid, boolean) to authenticated;
