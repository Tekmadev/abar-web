-- W6: placing an order and following it live (build plan section 11).
--
-- place_order() is the only way an order is created. It reads the restaurant's published menu
-- itself and prices every line again, the way priceCart() in packages/shared/src/rules/pricing.ts
-- does, so a client total is never trusted. get_my_order() reads one order back for the diner who
-- placed it. Every new order and every change to one is broadcast over Realtime, privately: to
-- the diner on "order:<order id>" and to the restaurant's members on "orders:<restaurant id>".

-- ---------------------------------------------------------------------------------------------
-- Weekly windows and opening hours, in the restaurant's own time zone
-- ---------------------------------------------------------------------------------------------

-- Whether a moment (day 0 = Sunday, minutes since midnight) falls in a window that opens at
-- p_open on any of p_days (every day when null) and closes at p_close. A close at or before the
-- open is after midnight. Same as isInWeeklyWindow() in packages/shared/src/rules/time.ts.
create function private.in_weekly_window(
  p_day int,
  p_minutes int,
  p_days int[],
  p_open int,
  p_close int
)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_open < p_close then
      (p_days is null or p_day = any (p_days)) and p_minutes >= p_open and p_minutes < p_close
    else
      ((p_days is null or p_day = any (p_days)) and p_minutes >= p_open)
      or ((p_days is null or ((p_day + 6) % 7) = any (p_days)) and p_minutes < p_close)
  end
$$;

-- 'HH:MM' or 'HH:MM:SS' to minutes since midnight; null for anything else.
create function private.minutes_of_day(p_time text)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
      then split_part(p_time, ':', 1)::int * 60 + split_part(p_time, ':', 2)::int
  end
$$;

-- Whether a restaurant with these opening hours (restaurants.hours, OpeningHours in the shared
-- package) is open at that local moment. Hours not entered yet do not stop orders: only the
-- restaurant knows, and it turned ordering on. Periods that cannot be read are skipped.
create function private.is_open_at(p_hours jsonb, p_day int, p_minutes int)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  with periods as (
    select
      case when jsonb_typeof(p -> 'day') = 'number' then (p ->> 'day')::numeric end as day,
      private.minutes_of_day(p ->> 'open') as open,
      private.minutes_of_day(p ->> 'close') as close
    from jsonb_array_elements(case when jsonb_typeof(p_hours) = 'array' then p_hours else '[]' end) p
  ),
  readable as (
    select day::int as day, open, close
    from periods
    where day in (0, 1, 2, 3, 4, 5, 6) and open is not null and close is not null
  )
  select not exists (select 1 from readable)
    or exists (
      select 1 from readable r
      where private.in_weekly_window(p_day, p_minutes, array[r.day], r.open, r.close)
    )
$$;

-- ---------------------------------------------------------------------------------------------
-- An order as clients read it
-- ---------------------------------------------------------------------------------------------

-- The order and its lines, as PlacedOrder in packages/shared/src/schemas/orders.ts reads them.
create function private.order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'restaurant_id', o.restaurant_id,
    'daily_number', o.daily_number,
    'status', o.status,
    'channel', o.channel,
    'table_label', o.table_label,
    'notes', o.notes,
    'subtotal_cents', o.subtotal_cents,
    'currency', o.currency,
    'cancel_reason', o.cancel_reason,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'item_id', i.item_id,
          'name_snapshot', i.name_snapshot,
          'variant_snapshot', i.variant_snapshot,
          'modifiers_snapshot', i.modifiers_snapshot,
          'quantity', i.quantity,
          'unit_price_cents', i.unit_price_cents,
          'line_total_cents', i.line_total_cents,
          'notes', i.notes
        ) order by i.position, i.created_at
      )
      from public.order_items i
      where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.id = p_order_id
$$;

-- Whether one line of PlaceOrderInput has the right shape (CartLineInput in the shared package):
-- itemId, variantId (or null), up to 50 optionIds, a whole quantity from 1 to 99, and notes of at
-- most 200 characters. Whether the dish and its choices exist is place_order's job.
create function private.is_order_line(p_line jsonb)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_quantity numeric;
begin
  if jsonb_typeof(p_line) is distinct from 'object' then
    return false;
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_line) k
    where k not in ('itemId', 'variantId', 'optionIds', 'quantity', 'notes')
  ) then
    return false;
  end if;
  if jsonb_typeof(p_line -> 'itemId') is distinct from 'string' or p_line ->> 'itemId' !~ c_uuid then
    return false;
  end if;
  if coalesce(jsonb_typeof(p_line -> 'variantId'), 'null') <> 'null'
    and (jsonb_typeof(p_line -> 'variantId') <> 'string' or p_line ->> 'variantId' !~ c_uuid)
  then
    return false;
  end if;
  if jsonb_typeof(p_line -> 'optionIds') is distinct from 'array'
    or jsonb_array_length(p_line -> 'optionIds') > 50
    or exists (
      select 1 from jsonb_array_elements(p_line -> 'optionIds') o
      where jsonb_typeof(o) <> 'string' or o #>> '{}' !~ c_uuid
    )
  then
    return false;
  end if;
  if jsonb_typeof(p_line -> 'quantity') is distinct from 'number' then
    return false;
  end if;
  v_quantity := (p_line ->> 'quantity')::numeric;
  if v_quantity <> trunc(v_quantity) or v_quantity < 1 or v_quantity > 99 then
    return false;
  end if;
  if coalesce(jsonb_typeof(p_line -> 'notes'), 'null') <> 'null'
    and (jsonb_typeof(p_line -> 'notes') <> 'string' or length(btrim(p_line ->> 'notes')) > 200)
  then
    return false;
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- place_order
-- ---------------------------------------------------------------------------------------------
-- p_order is PlaceOrderInput from the shared package:
--   { restaurantSlug, tableId, tableLabel?, channel, lines: [{ itemId, variantId, optionIds,
--     quantity, notes? }], notes?, idempotencyKey }
-- A malformed payload is a client bug and raises 22023. Anything a diner can fix comes back as
-- issues, every one found at once, with the codes of CartIssue and PlaceOrderIssue:
--   { "ok": true, "replayed": false, "order": <order> }
--   { "ok": true, "replayed": true, "order": <the order placed earlier with this key> }
--   { "ok": false, "issues": [{ "line": 0, "code": "item_sold_out", "until": "..." }, ...] }
-- Line -1 is the whole order: restaurant_unavailable, ordering_off, restaurant_closed,
-- too_many_orders, table_not_found, table_required, cart_empty, subtotal_too_large.
create function public.place_order(p_order jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  -- Same as MAX_PRICE_CENTS and MAX_SUBTOTAL_CENTS in packages/shared/src/constants.ts.
  c_max_price constant bigint := 10000000;
  c_max_subtotal constant bigint := 100000000;
  v_user_id uuid := private.require_user(null);
  v_key text;
  v_existing_id uuid;
  v_restaurant public.restaurants;
  v_local timestamp;
  v_day int;
  v_minutes int;
  v_channel public.order_channel;
  v_notes text;
  v_table_id uuid;
  v_table_label text;
  v_table public.dining_tables;
  v_has_tables boolean;
  v_lines jsonb;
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
  v_order_id uuid;
begin
  -- The payload's shape. Clients check it with PlaceOrderInput first.
  if jsonb_typeof(p_order) is distinct from 'object' then
    raise exception 'The order must be an object' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_order) k
    where k not in ('restaurantSlug', 'tableId', 'tableLabel', 'channel', 'lines', 'notes', 'idempotencyKey')
  ) then
    raise exception 'The order has a field place_order does not know' using errcode = '22023';
  end if;

  v_key := p_order ->> 'idempotencyKey';
  if jsonb_typeof(p_order -> 'idempotencyKey') is distinct from 'string' or v_key !~ c_uuid then
    raise exception 'idempotencyKey must be a UUID' using errcode = '22023';
  end if;
  v_key := lower(v_key);

  if jsonb_typeof(p_order -> 'restaurantSlug') is distinct from 'string' then
    raise exception 'restaurantSlug must be text' using errcode = '22023';
  end if;
  if p_order ->> 'channel' is null or p_order ->> 'channel' not in ('web', 'app') then
    raise exception 'channel must be web or app' using errcode = '22023';
  end if;
  v_channel := (p_order ->> 'channel')::public.order_channel;

  if coalesce(jsonb_typeof(p_order -> 'tableId'), 'null') = 'null' then
    v_table_id := null;
  elsif jsonb_typeof(p_order -> 'tableId') = 'string' and p_order ->> 'tableId' ~ c_uuid then
    v_table_id := (p_order ->> 'tableId')::uuid;
  else
    raise exception 'tableId must be a UUID or null' using errcode = '22023';
  end if;

  if coalesce(jsonb_typeof(p_order -> 'tableLabel'), 'null') = 'null' then
    v_table_label := null;
  elsif jsonb_typeof(p_order -> 'tableLabel') = 'string'
    and length(btrim(p_order ->> 'tableLabel')) between 1 and 30 then
    v_table_label := btrim(p_order ->> 'tableLabel');
  else
    raise exception 'tableLabel must be 1 to 30 characters' using errcode = '22023';
  end if;

  if coalesce(jsonb_typeof(p_order -> 'notes'), 'null') = 'null' then
    v_notes := null;
  elsif jsonb_typeof(p_order -> 'notes') = 'string' and length(btrim(p_order ->> 'notes')) <= 500 then
    v_notes := nullif(btrim(p_order ->> 'notes'), '');
  else
    raise exception 'notes must be at most 500 characters' using errcode = '22023';
  end if;

  v_lines := p_order -> 'lines';
  if jsonb_typeof(v_lines) is distinct from 'array' or jsonb_array_length(v_lines) > 50 then
    raise exception 'lines must be a list of at most 50 lines' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) l where not private.is_order_line(l)) then
    raise exception 'Every line needs an itemId, a variantId or null, optionIds and a quantity from 1 to 99'
      using errcode = '22023';
  end if;

  -- One attempt at a time per account and key, so a retried request never makes two orders.
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || v_user_id || ':' || v_key, 0));
  select o.id into v_existing_id
  from public.orders o
  where o.user_id = v_user_id and o.idempotency_key = v_key;
  if v_existing_id is not null then
    return jsonb_build_object('ok', true, 'replayed', true, 'order', private.order_json(v_existing_id));
  end if;

  -- The restaurant: live, taking orders through Abar, and open now.
  select r.* into v_restaurant
  from public.restaurants r
  where r.slug = lower(p_order ->> 'restaurantSlug') and r.status = 'live';
  if v_restaurant.id is null then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', 'restaurant_unavailable')));
  end if;
  if v_restaurant.ordering_mode = 'loyalty_only' then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', 'ordering_off')));
  end if;

  v_local := now() at time zone v_restaurant.timezone;
  v_day := extract(dow from v_local)::int;
  v_minutes := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  if not private.is_open_at(v_restaurant.hours, v_day, v_minutes) then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', 'restaurant_closed')));
  end if;

  -- At most 5 orders in 10 minutes per account: plenty for a table, not for a script.
  if (
    select count(*) from public.orders o
    where o.user_id = v_user_id and o.created_at > now() - interval '10 minutes'
  ) >= 5 then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', 'too_many_orders')));
  end if;

  -- The table: from the QR code (tableId wins) or as the diner typed it, case and spaces aside.
  if v_table_id is not null then
    select t.* into v_table
    from public.dining_tables t
    where t.id = v_table_id and t.restaurant_id = v_restaurant.id and t.active;
  elsif v_table_label is not null then
    select t.* into v_table
    from public.dining_tables t
    where t.restaurant_id = v_restaurant.id and t.active and lower(btrim(t.label)) = lower(v_table_label)
    order by t.position, t.label
    limit 1;
  end if;
  -- A restaurant that has not set up its tables takes the number as the diner typed it.
  v_has_tables := exists (
    select 1 from public.dining_tables t where t.restaurant_id = v_restaurant.id and t.active
  );
  if v_table.id is null and (v_table_id is not null or (v_table_label is not null and v_has_tables)) then
    v_issues := v_issues || jsonb_build_object('line', -1, 'code', 'table_not_found');
  elsif v_table.id is null and v_table_label is null and v_has_tables then
    v_issues := v_issues || jsonb_build_object('line', -1, 'code', 'table_required');
  end if;

  if jsonb_array_length(v_lines) = 0 then
    v_issues := v_issues || jsonb_build_object('line', -1, 'code', 'cart_empty');
    return jsonb_build_object('ok', false, 'issues', v_issues);
  end if;

  -- Every line, priced from the published menu as priceCart() does.
  for v_line, v_index in
    select l, (n - 1)::int from jsonb_array_elements(v_lines) with ordinality as e (l, n) order by n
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
    where i.id = v_item_id and i.restaurant_id = v_restaurant.id and m.status = 'published';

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
    ) then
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

  if jsonb_array_length(v_issues) > 0 then
    return jsonb_build_object('ok', false, 'issues', v_issues);
  end if;
  if v_too_large or v_subtotal > c_max_subtotal then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', 'subtotal_too_large')));
  end if;

  insert into public.orders (
    restaurant_id, guest_id, user_id, table_id, table_label, channel, notes, subtotal_cents,
    currency, idempotency_key
  ) values (
    v_restaurant.id,
    (select g.id from public.guests g where g.user_id = v_user_id),
    v_user_id, v_table.id, coalesce(v_table.label, v_table_label), v_channel, v_notes, v_subtotal,
    v_restaurant.currency,
    v_key
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, restaurant_id, item_id, name_snapshot, variant_snapshot, modifiers_snapshot,
    quantity, unit_price_cents, line_total_cents, notes, position
  )
  select v_order_id, v_restaurant.id, (l ->> 'item_id')::uuid, l ->> 'name_snapshot',
    case when jsonb_typeof(l -> 'variant_snapshot') = 'object' then l -> 'variant_snapshot' end,
    l -> 'modifiers_snapshot', (l ->> 'quantity')::int, (l ->> 'unit_price_cents')::int,
    (l ->> 'line_total_cents')::int, l ->> 'notes', (l ->> 'position')::int
  from jsonb_array_elements(v_priced) l;

  -- The kitchen ticket, when the restaurant prints its orders (printers come in W6b).
  if v_restaurant.ordering_mode = 'abar_screen_printer' then
    insert into public.print_jobs (printer_id, order_id, restaurant_id)
    select p.id, v_order_id, v_restaurant.id
    from public.printers p
    where p.restaurant_id = v_restaurant.id;
  end if;

  return jsonb_build_object('ok', true, 'replayed', false, 'order', private.order_json(v_order_id));
end;
$$;

comment on function public.place_order(jsonb) is
  'Places an order for the caller (anonymous sessions too) from PlaceOrderInput: checks the restaurant, its hours, the table and every line against the published menu, prices each line from the database and assigns the daily number. Idempotent per account and idempotencyKey. Answers { ok, replayed, order } or { ok: false, issues }.';

-- ---------------------------------------------------------------------------------------------
-- get_my_order
-- ---------------------------------------------------------------------------------------------

create function public.get_my_order(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
begin
  if not exists (select 1 from public.orders o where o.id = p_order_id and o.user_id = v_user_id) then
    return null;
  end if;
  return private.order_json(p_order_id);
end;
$$;

comment on function public.get_my_order(uuid) is
  'One order the caller placed, with its lines (PlacedOrder). Null when there is no such order or it is someone else''s.';

-- ---------------------------------------------------------------------------------------------
-- Live updates over Realtime (private Broadcast channels)
-- ---------------------------------------------------------------------------------------------
-- Clients join with { config: { private: true } } and listen for the INSERT and UPDATE events.
-- The payload is { record, operation }, record holding the order's id, restaurant_id,
-- daily_number, status, subtotal_cents, currency, table_label, cancel_reason, created_at and
-- updated_at. Clients read the whole order again with get_my_order() when they need more.

-- What every client on an order's channels receives.
create function private.order_broadcast(p_order public.orders, p_operation text)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select jsonb_build_object(
    'operation', p_operation,
    'record', jsonb_build_object(
      'id', p_order.id,
      'restaurant_id', p_order.restaurant_id,
      'daily_number', p_order.daily_number,
      'status', p_order.status,
      'subtotal_cents', p_order.subtotal_cents,
      'currency', p_order.currency,
      'table_label', p_order.table_label,
      'cancel_reason', p_order.cancel_reason,
      'created_at', p_order.created_at,
      'updated_at', p_order.updated_at
    )
  )
$$;

create function private.broadcast_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := private.order_broadcast(new, tg_op);
begin
  perform realtime.send(v_payload, tg_op, 'order:' || new.id, true);
  perform realtime.send(v_payload, tg_op, 'orders:' || new.restaurant_id, true);
  return null;
end;
$$;

create trigger orders_broadcast
  after insert or update on public.orders
  for each row execute function private.broadcast_order_change();

-- Who may join a private channel: the diner on their own order's channel, a restaurant's
-- members on its orders channel. Any other topic is refused.
create function private.can_join_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or p_topic is null then
    return false;
  end if;
  if p_topic ~ ('^order:' || c_uuid || '$') then
    return exists (
      select 1 from public.orders o
      where o.id = substr(p_topic, 7)::uuid and o.user_id = v_user_id
    );
  end if;
  if p_topic ~ ('^orders:' || c_uuid || '$') then
    return private.is_member(substr(p_topic, 8)::uuid);
  end if;
  return false;
end;
$$;

create policy "diners and members receive their order updates"
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.can_join_topic((select realtime.topic())))
  );

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.in_weekly_window(int, int, int[], int, int) from public;
revoke all on function private.minutes_of_day(text) from public;
revoke all on function private.is_open_at(jsonb, int, int) from public;
revoke all on function private.order_json(uuid) from public;
revoke all on function private.is_order_line(jsonb) from public;
revoke all on function private.order_broadcast(public.orders, text) from public;
revoke all on function private.broadcast_order_change() from public;
revoke all on function private.can_join_topic(text) from public, anon, authenticated, service_role;
revoke all on function public.place_order(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.get_my_order(uuid) from public, anon, authenticated, service_role;

grant execute on function private.can_join_topic(text) to authenticated;
grant execute on function public.place_order(jsonb) to authenticated;
grant execute on function public.get_my_order(uuid) to authenticated;
