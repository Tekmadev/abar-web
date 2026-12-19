-- W6c-1: friends at one table order together (docs/DATA_MODEL.md, "Group orders"; the design is
-- docs/GROUP_ORDERING.md).
--
-- A group is one shared order being chosen, the rounds already sent, and who owes what. Its tables
-- are in the private schema: guests read and change their group only through the functions below,
-- which check that they are in it. A round is an ordinary order, placed for the host, with a member
-- on every line.
--
-- Locks: a function that concerns a guest's place in a group takes that guest's advisory lock
-- first, then the group's row. Everything else takes the group's row alone.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table private.group_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid,
  table_label text not null check (length(table_label) between 1 and 30),
  -- In the host's link, https://abar.food/g/<code>: whoever has it joins at once.
  code text not null unique default private.random_code(16)
    check (code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{16}$'),
  started_by_guest_id uuid references public.guests (id) on delete set null,
  -- Made by the phone, so starting twice gives one group.
  request_id uuid not null,
  split text not null default 'own' check (split in ('host', 'even', 'own')),
  -- The paper bill's total as the host typed it, with tax and tip. Null until then.
  bill_total_cents integer check (bill_total_cents between 1 and 500000),
  -- Rises with every change members can see.
  version integer not null default 1,
  -- Rises when a dish of the round being chosen changes: what the host checked is what is sent.
  cart_version integer not null default 1,
  -- While it is in the future the host is checking the order, and nobody changes a dish.
  locked_until timestamptz,
  nudged_at timestamptz,
  last_change_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id),
  unique (started_by_guest_id, request_id),
  foreign key (table_id, restaurant_id)
    references public.dining_tables (id, restaurant_id) on delete set null (table_id)
);

create index group_orders_table_idx on private.group_orders (table_id, last_change_at desc);
create index group_orders_restaurant_idx on private.group_orders (restaurant_id, last_change_at desc);

-- One row per guest and group, kept when they leave: their dishes may be on the bill. The first
-- name is read from the guest, never copied here.
create table private.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  restaurant_id uuid not null,
  guest_id uuid references public.guests (id) on delete set null,
  status text not null check (status in ('asking', 'in', 'declined', 'left', 'removed')),
  is_host boolean not null default false,
  -- 0 for who started the group, then counting up as guests come in. Never changes.
  seat smallint check (seat >= 0),
  ready boolean not null default false,
  asked_at timestamptz,
  -- When the host took them out: the link lets them in again only after the host does.
  removed_at timestamptz,
  -- What staff ticked as paid: the guest's part as it was then.
  paid_cents integer check (paid_cents >= 0),
  created_at timestamptz not null default now(),
  unique (id, restaurant_id),
  unique (group_id, id),
  unique (group_id, guest_id),
  unique (group_id, seat),
  foreign key (group_id, restaurant_id)
    references private.group_orders (id, restaurant_id) on delete cascade,
  constraint group_members_in_has_seat check (status <> 'in' or seat is not null)
);

create unique index group_members_one_host on private.group_members (group_id) where is_host;
create index group_members_guest_idx on private.group_members (guest_id);

alter table public.orders
  add column group_id uuid,
  -- 1 for the first order the group sent.
  add column group_round smallint check (group_round >= 1),
  add constraint orders_group_round check ((group_id is null) = (group_round is null)),
  add constraint orders_group_fk foreign key (group_id, restaurant_id)
    references private.group_orders (id, restaurant_id);
create unique index orders_group_idx on public.orders (group_id, group_round)
  where group_id is not null;

alter table public.order_items
  add column group_member_id uuid,
  add column for_everyone boolean not null default false,
  add constraint order_items_for_everyone_in_group
    check (not for_everyone or group_member_id is not null),
  add constraint order_items_group_member_fk foreign key (group_member_id, restaurant_id)
    references private.group_members (id, restaurant_id);
create index order_items_group_member_idx on public.order_items (group_member_id)
  where group_member_id is not null;

-- The round being chosen. A line the kitchen has keeps only its id, so a late retry of the phone
-- that added it does not add the dish to the next round.
create table private.group_lines (
  group_id uuid not null,
  -- Made by the phone.
  id uuid not null,
  member_id uuid not null,
  position bigint generated always as identity,
  for_everyone boolean not null default false,
  -- CartLineInput in the shared package.
  line jsonb check (jsonb_typeof(line) = 'object'),
  order_id uuid references public.orders (id) on delete cascade,
  primary key (group_id, id),
  foreign key (group_id, member_id)
    references private.group_members (group_id, id) on delete cascade,
  constraint group_lines_sent_or_not check ((line is null) = (order_id is not null))
);

create index group_lines_member_idx on private.group_lines (group_id, member_id);
create index group_lines_order_idx on private.group_lines (order_id);

-- Who was in the group when a round was sent: dishes for everyone are theirs.
create table private.group_round_members (
  order_id uuid not null references public.orders (id) on delete cascade,
  member_id uuid not null references private.group_members (id) on delete cascade,
  primary key (order_id, member_id)
);

create index group_round_members_member_idx on private.group_round_members (member_id);

alter table private.group_orders enable row level security;
alter table private.group_members enable row level security;
alter table private.group_lines enable row level security;
alter table private.group_round_members enable row level security;
revoke all on table private.group_orders from public, anon, authenticated, service_role;
revoke all on table private.group_members from public, anon, authenticated, service_role;
revoke all on table private.group_lines from public, anon, authenticated, service_role;
revoke all on table private.group_round_members from public, anon, authenticated, service_role;

-- A round holds other guests' notes, so whoever sent it reads it through get_my_order() only.
alter policy "diners read their own order items"
  on public.order_items
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid()) and o.group_id is null
  ));

-- ---------------------------------------------------------------------------------------------
-- Placing an order, in parts that place_order() and send_group_order() share
-- ---------------------------------------------------------------------------------------------

-- Why this restaurant takes no order from this account now (a whole-order issue code), or null.
create function private.order_refusal(p_restaurant public.restaurants, p_user_id uuid)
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
  ) then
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

-- Every line (each passes private.is_order_line), priced from the published menu as priceCart() in
-- packages/shared/src/rules/pricing.ts does: { issues, lines, subtotal_cents }. An issue's line is
-- its place in p_lines, or -1 for the whole order. lines holds every line only without issues.
create function private.price_order_lines(p_restaurant public.restaurants, p_lines jsonb)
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

  if jsonb_array_length(v_issues) = 0 and (v_too_large or v_subtotal > c_max_subtotal) then
    v_issues := v_issues || jsonb_build_object('line', -1, 'code', 'subtotal_too_large');
  end if;
  return jsonb_build_object('issues', v_issues, 'lines', v_priced, 'subtotal_cents', v_subtotal);
end;
$$;

-- Writes an order with the lines private.price_order_lines() priced, and its kitchen tickets.
create function private.insert_order(
  p_restaurant public.restaurants,
  p_user_id uuid,
  p_table_id uuid,
  p_table_label text,
  p_channel public.order_channel,
  p_notes text,
  p_key text,
  p_lines jsonb,
  p_subtotal_cents bigint,
  p_group_id uuid default null,
  p_group_round int default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
begin
  insert into public.orders (
    restaurant_id, guest_id, user_id, table_id, table_label, channel, notes, subtotal_cents,
    currency, idempotency_key, group_id, group_round
  ) values (
    p_restaurant.id,
    (select g.id from public.guests g where g.user_id = p_user_id),
    p_user_id, p_table_id, p_table_label, p_channel, p_notes, p_subtotal_cents,
    p_restaurant.currency, p_key, p_group_id, p_group_round
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, restaurant_id, item_id, name_snapshot, variant_snapshot, modifiers_snapshot,
    quantity, unit_price_cents, line_total_cents, notes, position, group_member_id, for_everyone
  )
  select v_order_id, p_restaurant.id, (l ->> 'item_id')::uuid, l ->> 'name_snapshot',
    case when jsonb_typeof(l -> 'variant_snapshot') = 'object' then l -> 'variant_snapshot' end,
    l -> 'modifiers_snapshot', (l ->> 'quantity')::int, (l ->> 'unit_price_cents')::int,
    (l ->> 'line_total_cents')::int, l ->> 'notes', (l ->> 'position')::int,
    (l ->> 'group_member_id')::uuid, coalesce((l ->> 'for_everyone')::boolean, false)
  from jsonb_array_elements(p_lines) l;

  -- The kitchen ticket, when the restaurant prints its orders (printers come in W6b).
  if p_restaurant.ordering_mode = 'abar_screen_printer' then
    insert into public.print_jobs (printer_id, order_id, restaurant_id)
    select p.id, v_order_id, p_restaurant.id
    from public.printers p
    where p.restaurant_id = p_restaurant.id;
  end if;
  return v_order_id;
end;
$$;

-- As in 20261216070000_place_order, with the parts above taken out of it.
create or replace function public.place_order(p_order jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_user_id uuid := private.require_user(null);
  v_key text;
  v_existing_id uuid;
  v_restaurant public.restaurants;
  v_channel public.order_channel;
  v_notes text;
  v_table_id uuid;
  v_table_label text;
  v_table public.dining_tables;
  v_has_tables boolean;
  v_lines jsonb;
  v_refusal text;
  v_issues jsonb := '[]';
  v_priced jsonb;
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

  -- The restaurant: live, taking orders through Abar, and open now; and not too many from one account.
  select r.* into v_restaurant
  from public.restaurants r
  where r.slug = lower(p_order ->> 'restaurantSlug');
  v_refusal := private.order_refusal(v_restaurant, v_user_id);
  if v_refusal is not null then
    return jsonb_build_object('ok', false, 'issues',
      jsonb_build_array(jsonb_build_object('line', -1, 'code', v_refusal)));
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

  v_priced := private.price_order_lines(v_restaurant, v_lines);
  v_issues := v_issues || (v_priced -> 'issues');
  if jsonb_array_length(v_issues) > 0 then
    return jsonb_build_object('ok', false, 'issues', v_issues);
  end if;

  v_order_id := private.insert_order(
    v_restaurant, v_user_id, v_table.id, coalesce(v_table.label, v_table_label), v_channel, v_notes,
    v_key, v_priced -> 'lines', (v_priced ->> 'subtotal_cents')::bigint
  );
  return jsonb_build_object('ok', true, 'replayed', false, 'order', private.order_json(v_order_id));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Who owes what
-- ---------------------------------------------------------------------------------------------

-- Each guest's part of one round, before tax and tip: their own dishes, and an equal part of the
-- dishes for everyone. Whole cents that add up to the round; cents left over go to the lowest
-- seats. Only those who had something.
create function private.group_round_parts(p_order_id uuid)
returns table (member_id uuid, guest_id uuid, cents int)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select m.id, m.guest_id, row_number() over (order by m.seat) as place, count(*) over () as total
    from private.group_round_members rm
    join private.group_members m on m.id = rm.member_id
    where rm.order_id = p_order_id
  ),
  own as (
    select i.group_member_id as id, sum(i.line_total_cents) as cents
    from public.order_items i
    where i.order_id = p_order_id and not i.for_everyone
    group by i.group_member_id
  ),
  shared as (
    select count(*) as dishes, coalesce(sum(i.line_total_cents), 0) as cents
    from public.order_items i
    where i.order_id = p_order_id and i.for_everyone
  )
  select p.id, p.guest_id,
    (coalesce(o.cents, 0) + s.cents / p.total
      + case when p.place <= s.cents % p.total then 1 else 0 end)::int
  from people p
  cross join shared s
  left join own o on o.id = p.id
  where o.id is not null or s.dishes > 0
$$;

-- Each guest's part of the whole bill, as the host split it: everyone in the group, and those who
-- left after they had something. Whole cents that add up to the typed total, or to the rounds when
-- none is typed. Cancelled rounds are not on the bill.
create function private.group_bill_parts(p_group_id uuid)
returns table (member_id uuid, cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with rounds as (
    select o.id, o.subtotal_cents
    from public.orders o
    where o.group_id = p_group_id and o.status <> 'cancelled'
  ),
  had as (
    select p.member_id, sum(p.cents) as cents
    from rounds r
    cross join lateral private.group_round_parts(r.id) p
    group by p.member_id
  ),
  bill as (
    select g.split,
      coalesce(g.bill_total_cents, (select sum(r.subtotal_cents) from rounds r), 0)::numeric as total,
      coalesce((select sum(h.cents) from had h), 0) as eaten
    from private.group_orders g
    where g.id = p_group_id
  ),
  weights as (
    select m.id, m.seat, b.total,
      case
        when b.split = 'host' then case when m.is_host then 1 else 0 end
        -- Dishes that cost nothing say nothing about who owes a typed total.
        when b.split = 'even' or b.eaten = 0 then 1
        else coalesce(h.cents, 0)
      end::numeric as weight
    from private.group_members m
    cross join bill b
    left join had h on h.member_id = m.id
    where m.group_id = p_group_id and (m.status = 'in' or m.is_host or h.member_id is not null)
  ),
  floors as (
    select w.*, div(w.total * w.weight, nullif(sum(w.weight) over (), 0)) as base
    from weights w
  )
  select f.id,
    (coalesce(f.base, 0) + case
      when f.weight > 0
        and row_number() over (partition by f.weight > 0 order by f.seat)
          <= f.total - sum(coalesce(f.base, 0)) over ()
      then 1 else 0 end)::bigint
  from floors f
$$;

-- ---------------------------------------------------------------------------------------------
-- An order as clients read it, with its group
-- ---------------------------------------------------------------------------------------------

-- PlacedOrder in the shared package. Notes are for the kitchen and whoever wrote them: with
-- p_all_notes they are all there, else only those of the member p_reader_id, and has_note says
-- that there is one.
create function private.order_json_as(p_order_id uuid, p_reader_id uuid, p_all_notes boolean)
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
    -- The host writes the round's note.
    'notes', case
      when p_all_notes or exists (
        select 1 from private.group_members m
        join public.guests g on g.id = m.guest_id
        where m.id = p_reader_id and g.user_id = o.user_id
      ) then o.notes
    end,
    'subtotal_cents', o.subtotal_cents,
    'currency', o.currency,
    'cancel_reason', o.cancel_reason,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'group', case when o.group_id is not null then jsonb_build_object(
      'id', o.group_id,
      'round', o.group_round,
      'me', p_reader_id,
      -- Whoever is the host now: their phone rings when the round is ready.
      'host', (select m.id from private.group_members m where m.group_id = o.group_id and m.is_host),
      -- What the reader had of this round.
      'my_cents', (
        select p.cents from private.group_round_parts(o.id) p where p.member_id = p_reader_id
      ),
      'members', coalesce((
        select jsonb_agg(
          jsonb_build_object('id', m.id, 'first_name', g.first_name, 'seat', m.seat)
          order by m.seat
        )
        from private.group_round_members rm
        join private.group_members m on m.id = rm.member_id
        left join public.guests g on g.id = m.guest_id
        where rm.order_id = o.id
      ), '[]'::jsonb)
    ) end,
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
          'notes', case when p_all_notes or i.group_member_id = p_reader_id then i.notes end,
          'has_note', i.notes is not null,
          'member_id', i.group_member_id,
          'for_everyone', i.for_everyone
        ) order by i.position, i.created_at
      )
      from public.order_items i
      where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.id = p_order_id
$$;

-- As the restaurant reads it, or the only guest of an order without a group.
create or replace function private.order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$ select private.order_json_as(p_order_id, null, true) $$;

-- The member this account is in the order's group, when it may read the order: it was there when the
-- round was sent, or is in the group now.
create function private.order_member_id(p_order public.orders, p_user_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
  from public.guests g
  join private.group_members m on m.guest_id = g.id and m.group_id = p_order.group_id
  where g.user_id = p_user_id
    and (
      m.status = 'in'
      or exists (
        select 1 from private.group_round_members rm
        where rm.order_id = p_order.id and rm.member_id = m.id
      )
    )
$$;

-- The order as this account reads it, or null when it is not theirs.
create function private.my_order_json(p_order_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_member_id uuid;
begin
  select * into v_order from public.orders o where o.id = p_order_id;
  if v_order.group_id is not null then
    v_member_id := private.order_member_id(v_order, p_user_id);
    return case
      when v_member_id is not null then private.order_json_as(v_order.id, v_member_id, false)
    end;
  end if;
  return case when v_order.user_id = p_user_id then private.order_json(v_order.id) end;
end;
$$;

create or replace function public.get_my_order(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
begin
  return private.my_order_json(p_order_id, v_user_id);
end;
$$;

comment on function public.get_my_order(uuid) is
  'One order the caller placed, or a round of a group they were in, with its lines (PlacedOrder). Other members'' notes are left out. Null when there is no such order or it is someone else''s.';

create or replace function public.get_my_orders(
  p_limit integer default 20,
  p_before timestamptz default null,
  p_active_only boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  -- 1 to 50; anything else is brought into that range.
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  return coalesce((
    select jsonb_agg(
      private.my_order_json(o.id, v_user_id) || jsonb_build_object(
        'restaurant', jsonb_build_object('name', r.name, 'slug', r.slug, 'timezone', r.timezone)
      )
      order by o.created_at desc, o.id desc
    )
    from (
      select o.id, o.restaurant_id, o.created_at
      from public.orders o
      where o.id in (
          select mine.id from public.orders mine
          where mine.user_id = v_user_id and mine.group_id is null
          union all
          select rm.order_id
          from public.guests g
          join private.group_members m on m.guest_id = g.id
          join private.group_round_members rm on rm.member_id = m.id
          where g.user_id = v_user_id
        )
        and (p_before is null or o.created_at < p_before)
        and (
          not coalesce(p_active_only, false)
          or o.status in ('new', 'accepted', 'preparing', 'ready')
        )
      order by o.created_at desc, o.id desc
      limit v_limit
    ) o
    join public.restaurants r on r.id = o.restaurant_id
  ), '[]'::jsonb);
end;
$$;

comment on function public.get_my_orders(integer, timestamptz, boolean) is
  'The orders the caller placed and the rounds of groups they were in, newest first (MyOrders): each a PlacedOrder with its restaurant''s name, slug and time zone. p_limit 1 to 50 (default 20); p_before: only orders placed before this time, for the next page; p_active_only: only new, accepted, preparing and ready orders. Anonymous sessions too, like get_my_order.';

-- ---------------------------------------------------------------------------------------------
-- The group as its members read it
-- ---------------------------------------------------------------------------------------------

-- How long a group stays open after its last change (GROUP_IDLE_HOURS).
create function private.group_idle_time()
returns interval
language sql
immutable
parallel safe
set search_path = ''
as $$ select interval '4 hours' $$;

create function private.group_status(p_group private.group_orders)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_group.closed_at is not null
      or p_group.last_change_at + private.group_idle_time() <= now() then 'closed'
    when p_group.locked_until > now() then 'locked'
    else 'open'
  end
$$;

create function private.group_restaurant(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name, 'currency', r.currency)
  from public.restaurants r where r.id = p_restaurant_id
$$;

-- Group in the shared package, for one member who is in it. A dish's note is for whoever wrote it,
-- and for the host while checking the order. Only the host sees the link's code and who is asking.
create function private.group_json(p_group private.group_orders, p_me private.group_members)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_group.id,
    'version', p_group.version,
    'cart_version', p_group.cart_version,
    'status', s.status,
    'started_at', p_group.created_at,
    'locked_until', case when s.status = 'locked' then p_group.locked_until end,
    'closes_at', coalesce(p_group.closed_at, p_group.last_change_at + private.group_idle_time()),
    'restaurant', private.group_restaurant(p_group.restaurant_id),
    'table_label', p_group.table_label,
    'code', case when p_me.is_host and s.status <> 'closed' then p_group.code end,
    'me', p_me.id,
    'host', (select m.id from private.group_members m where m.group_id = p_group.id and m.is_host),
    'members', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id, 'first_name', g.first_name, 'seat', m.seat, 'status', m.status,
          'ready', m.ready
        ) order by m.seat nulls last, m.asked_at, m.id
      )
      from private.group_members m
      left join public.guests g on g.id = m.guest_id
      where m.group_id = p_group.id
        and (
          m.status = 'in'
          or (m.status = 'asking' and p_me.is_host and s.status <> 'closed')
          or exists (select 1 from private.group_round_members rm where rm.member_id = m.id)
        )
    ), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', l.id, 'member_id', l.member_id, 'for_everyone', l.for_everyone,
          'has_note', l.line ->> 'notes' is not null,
          'line', case
            when l.member_id = p_me.id or (p_me.is_host and s.status = 'locked') then l.line
            else l.line || '{"notes": null}'
          end
        ) order by l.position
      )
      from private.group_lines l
      where l.group_id = p_group.id and l.order_id is null and s.status <> 'closed'
    ), '[]'::jsonb),
    'rounds', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'order_id', o.id, 'round', o.group_round, 'daily_number', o.daily_number,
          'status', o.status, 'subtotal_cents', o.subtotal_cents, 'created_at', o.created_at
        ) order by o.group_round
      )
      from public.orders o where o.group_id = p_group.id
    ), '[]'::jsonb),
    'bill', jsonb_build_object(
      'split', p_group.split,
      'subtotal_cents', (
        select coalesce(sum(o.subtotal_cents), 0)
        from public.orders o where o.group_id = p_group.id and o.status <> 'cancelled'
      ),
      'total_cents', p_group.bill_total_cents,
      'parts', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'member_id', p.member_id, 'cents', p.cents, 'paid_cents', coalesce(m.paid_cents, 0)
          ) order by m.seat
        )
        from private.group_bill_parts(p_group.id) p
        join private.group_members m on m.id = p.member_id
      ), '[]'::jsonb)
    )
  )
  from (select private.group_status(p_group) as status) s
$$;

-- GroupResult in the shared package: { ok, error?, group_id, status, restaurant, table_label, group },
-- where status is the caller's own place in the group, and group is null unless they are in it. Where
-- the group is stays known to someone who waits to be let in, also after their app starts again.
create function private.group_answer(p_member_id uuid, p_error text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me private.group_members;
  v_group private.group_orders;
begin
  select * into strict v_me from private.group_members m where m.id = p_member_id;
  select * into strict v_group from private.group_orders g where g.id = v_me.group_id;
  return jsonb_build_object(
    'ok', p_error is null,
    'group_id', v_group.id,
    'status', v_me.status,
    'restaurant', private.group_restaurant(v_group.restaurant_id),
    'table_label', v_group.table_label,
    'group', case when v_me.status = 'in' then private.group_json(v_group, v_me) end
  ) || case when p_error is null then '{}'::jsonb else jsonb_build_object('error', p_error) end;
end;
$$;

create function private.group_error(p_error text)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;

-- ---------------------------------------------------------------------------------------------
-- Live updates
-- ---------------------------------------------------------------------------------------------

-- What goes out on the private topic group:<group id>: never a name or a dish, so it does not
-- matter that a phone stays on the topic for a moment after its guest was taken out.
create function private.broadcast_group(p_group_id uuid, p_version int)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select realtime.send(
    jsonb_build_object('version', p_version, 'kind', 'changed'), 'changed', 'group:' || p_group_id,
    true
  )
$$;

-- Something in the group changed; p_cart when it was a dish of the round being chosen.
create function private.touch_group(p_group_id uuid, p_cart boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_version int;
begin
  update private.group_orders g
  set version = g.version + 1,
      cart_version = g.cart_version + case when p_cart then 1 else 0 end,
      last_change_at = now()
  where g.id = p_group_id
  returning g.version into v_version;
  perform private.broadcast_group(p_group_id, v_version);
end;
$$;

-- The kitchen moved a round. It does not keep the group open longer, and a cancelled round makes
-- the typed total wrong.
create function private.touch_order_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version int;
begin
  update private.group_orders g
  set version = g.version + 1,
      bill_total_cents = case when new.status = 'cancelled' then null else g.bill_total_cents end
  where g.id = new.group_id
  returning g.version into v_version;
  perform private.broadcast_group(new.group_id, v_version);
  return null;
end;
$$;

create trigger orders_touch_group
  after update of status on public.orders
  for each row when (new.group_id is not null and new.status <> old.status)
  execute function private.touch_order_group();

create or replace function private.can_join_topic(p_topic text)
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
      where o.id = substr(p_topic, 7)::uuid
        and case
          when o.group_id is null then o.user_id = v_user_id
          else private.order_member_id(o, v_user_id) is not null
        end
    );
  end if;
  if p_topic ~ ('^group:' || c_uuid || '$') then
    return exists (
      select 1 from private.group_members m
      join public.guests g on g.id = m.guest_id
      where m.group_id = substr(p_topic, 7)::uuid
        and g.user_id = v_user_id
        and m.status in ('in', 'asking')
    );
  end if;
  if p_topic ~ ('^reward:' || c_uuid || '$') then
    return exists (
      select 1 from public.rewards r
      join public.guests g on g.id = r.guest_id
      where r.id = substr(p_topic, 8)::uuid and g.user_id = v_user_id
    );
  end if;
  if p_topic ~ ('^points:' || c_uuid || '$') then
    return exists (
      select 1 from public.guests g
      where g.id = substr(p_topic, 8)::uuid and g.user_id = v_user_id
    );
  end if;
  if p_topic ~ ('^orders:' || c_uuid || '$') then
    return private.is_member(substr(p_topic, 8)::uuid)
      or coalesce((private.current_device()).restaurant_id = substr(p_topic, 8)::uuid, false);
  end if;
  return false;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Getting into a group
-- ---------------------------------------------------------------------------------------------

-- The caller's guest, when they have finished signing up; else null.
create function private.signed_up_guest_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id from public.guests g
  where g.user_id = private.require_user(null) and private.is_signed_up(g.id)
$$;

-- One change at a time to where a guest is, so they are never in two groups. Taken before a group's
-- row, never after it.
create function private.lock_group_guest(p_guest_id uuid)
returns void
language sql
volatile
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('group_guest:' || p_guest_id, 0)) $$;

-- The open group a guest is in, or null.
create function private.open_group_member(p_guest_id uuid)
returns private.group_members
language sql
stable
security definer
set search_path = ''
as $$
  select m
  from private.group_members m
  join private.group_orders g on g.id = m.group_id
  where m.guest_id = p_guest_id and m.status = 'in' and private.group_status(g) <> 'closed'
  order by m.created_at desc
  limit 1
$$;

-- MAX_GROUP_PEOPLE.
create function private.group_is_full(p_group_id uuid, p_status text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) >= 20 from private.group_members m
  where m.group_id = p_group_id and m.status = p_status
$$;

-- Puts a guest in a group whose row the caller has locked. Null, or why not: 'in_another_group' or
-- 'full'. The caller holds the guest's lock too.
create function private.admit_to_group(p_group private.group_orders, p_guest_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if (private.open_group_member(p_guest_id)).group_id <> p_group.id then
    return 'in_another_group';
  end if;
  if private.group_is_full(p_group.id, 'in') then
    return 'full';
  end if;
  insert into private.group_members as m (group_id, restaurant_id, guest_id, status, seat)
  values (
    p_group.id, p_group.restaurant_id, p_guest_id, 'in',
    (select coalesce(max(x.seat) + 1, 0) from private.group_members x where x.group_id = p_group.id)
  )
  on conflict (group_id, guest_id)
    do update set
      status = 'in', ready = false, removed_at = null, seat = coalesce(m.seat, excluded.seat);
  perform private.touch_group(p_group.id);
  return null;
end;
$$;

-- Starts a group at a table, with the caller as its host. Errors: 'sign_up_first',
-- 'restaurant_unavailable', 'ordering_off', 'restaurant_closed', 'too_many_orders',
-- 'table_not_found', 'in_another_group' (with that group) or 'too_soon' (ten in an hour). The same
-- p_request_id again answers with the same group.
create function public.start_group_order(
  p_restaurant_slug text,
  p_table_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid := private.signed_up_guest_id();
  v_restaurant public.restaurants;
  v_table public.dining_tables;
  v_member private.group_members;
  v_group private.group_orders;
  v_refusal text;
begin
  if p_request_id is null then
    raise exception 'p_request_id is required' using errcode = '22023';
  end if;
  if v_guest_id is null then
    return private.group_error('sign_up_first');
  end if;
  perform private.lock_group_guest(v_guest_id);

  select m.* into v_member
  from private.group_orders g
  join private.group_members m on m.group_id = g.id and m.guest_id = v_guest_id
  where g.started_by_guest_id = v_guest_id and g.request_id = p_request_id;
  if found then
    return private.group_answer(v_member.id);
  end if;
  v_member := private.open_group_member(v_guest_id);
  if v_member.id is not null then
    return private.group_answer(v_member.id, 'in_another_group');
  end if;

  select * into v_restaurant from public.restaurants r where r.slug = lower(p_restaurant_slug);
  v_refusal := private.order_refusal(v_restaurant, (select auth.uid()));
  if v_refusal is not null then
    return private.group_error(v_refusal);
  end if;
  select * into v_table
  from public.dining_tables t
  where t.id = p_table_id and t.restaurant_id = v_restaurant.id and t.active;
  if v_table.id is null then
    return private.group_error('table_not_found');
  end if;
  if (
    select count(*) from private.group_orders g
    where g.started_by_guest_id = v_guest_id and g.created_at > now() - interval '1 hour'
  ) >= 10 then
    return private.group_error('too_soon');
  end if;

  -- What was chosen and never sent is of no use to anyone once its group has ended.
  delete from private.group_lines l
  using private.group_orders g
  where g.id = l.group_id
    and g.restaurant_id = v_restaurant.id
    and l.order_id is null
    and private.group_status(g) = 'closed';

  insert into private.group_orders (
    restaurant_id, table_id, table_label, started_by_guest_id, request_id
  ) values (v_restaurant.id, v_table.id, v_table.label, v_guest_id, p_request_id)
  returning * into v_group;
  insert into private.group_members (group_id, restaurant_id, guest_id, status, is_host, seat)
  values (v_group.id, v_restaurant.id, v_guest_id, 'in', true, 0)
  returning * into v_member;
  return private.group_answer(v_member.id);
end;
$$;

-- The open groups at a table, for someone who scanned its code: [{ id, started_at }], the newest
-- first. No name and no dish: a table's code never changes, so anyone may have it.
create function public.find_table_groups(p_table_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user(null);
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', g.id, 'started_at', g.created_at) order by g.created_at desc, g.id
    )
    from private.group_orders g
    join public.restaurants r on r.id = g.restaurant_id and r.status = 'live'
    where g.table_id = p_table_id and private.group_status(g) <> 'closed'
  ), '[]'::jsonb);
end;
$$;

-- Joins with the code in the host's link. Errors: 'sign_up_first', 'not_found', 'closed',
-- 'removed' (the host took them out; they can ask), 'in_another_group' or 'full'.
create function public.join_group_order(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid := private.signed_up_guest_id();
  v_group private.group_orders;
  v_me private.group_members;
  v_error text;
begin
  if v_guest_id is null then
    return private.group_error('sign_up_first');
  end if;
  perform private.lock_group_guest(v_guest_id);
  select * into v_group
  from private.group_orders g
  where g.code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'))
  for update;
  if v_group.id is null then
    return private.group_error('not_found');
  end if;
  select * into v_me from private.group_members m
  where m.group_id = v_group.id and m.guest_id = v_guest_id;
  if private.group_status(v_group) = 'closed' then
    return private.group_error('closed');
  end if;
  if v_me.status = 'in' then
    return private.group_answer(v_me.id);
  end if;
  if v_me.removed_at is not null then
    return private.group_error('removed');
  end if;

  v_error := private.admit_to_group(v_group, v_guest_id);
  if v_error is not null then
    return private.group_error(v_error);
  end if;
  select * into v_me from private.group_members m
  where m.group_id = v_group.id and m.guest_id = v_guest_id;
  return private.group_answer(v_me.id);
end;
$$;

-- Asks the host to be let in, after scanning the table's code. The answer's status is 'asking', or
-- 'in' for someone who already is. Errors: 'sign_up_first', 'not_found', 'closed',
-- 'in_another_group', 'full', or 'too_soon' with retry_at (once a minute).
create function public.ask_to_join_group(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid := private.signed_up_guest_id();
  v_group private.group_orders;
  v_me private.group_members;
begin
  if v_guest_id is null then
    return private.group_error('sign_up_first');
  end if;
  perform private.lock_group_guest(v_guest_id);
  select * into v_group from private.group_orders g where g.id = p_group_id for update;
  if v_group.id is null then
    return private.group_error('not_found');
  end if;
  if private.group_status(v_group) = 'closed' then
    return private.group_error('closed');
  end if;
  select * into v_me from private.group_members m
  where m.group_id = v_group.id and m.guest_id = v_guest_id;
  if v_me.status in ('in', 'asking') then
    return private.group_answer(v_me.id);
  end if;
  if (private.open_group_member(v_guest_id)).id is not null then
    return private.group_error('in_another_group');
  end if;
  if v_me.asked_at > now() - interval '1 minute' then
    return private.group_error('too_soon')
      || jsonb_build_object('retry_at', v_me.asked_at + interval '1 minute');
  end if;
  if private.group_is_full(v_group.id, 'in') or private.group_is_full(v_group.id, 'asking') then
    return private.group_error('full');
  end if;

  insert into private.group_members as m (group_id, restaurant_id, guest_id, status, asked_at)
  values (v_group.id, v_group.restaurant_id, v_guest_id, 'asking', now())
  on conflict (group_id, guest_id) do update set status = 'asking', asked_at = now()
  returning * into v_me;
  perform private.touch_group(v_group.id);
  return private.group_answer(v_me.id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What members do
-- ---------------------------------------------------------------------------------------------

-- The first half of every function below: the caller's group, with its row locked, and their place
-- in it. refused is the answer when they are not in it ('not_found'), it has ended ('closed'), or
-- p_host is asked for and they are not the host ('not_host').
create function private.open_group(
  p_group_id uuid,
  p_host boolean,
  out grp private.group_orders,
  out me private.group_members,
  out refused jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_member_id uuid;
begin
  -- Nobody else holds up a group by asking about it.
  select m.id into v_member_id
  from private.group_members m
  join public.guests g on g.id = m.guest_id
  where m.group_id = p_group_id and g.user_id = v_user_id;
  if v_member_id is null then
    refused := private.group_error('not_found');
    return;
  end if;
  select * into strict grp from private.group_orders g where g.id = p_group_id for update;
  select * into strict me from private.group_members m where m.id = v_member_id;
  if me.status <> 'in' then
    refused := private.group_answer(me.id, 'not_found');
  elsif private.group_status(grp) = 'closed' then
    refused := private.group_answer(me.id, 'closed');
  elsif p_host and not me.is_host then
    refused := private.group_answer(me.id, 'not_host');
  end if;
end;
$$;

-- The group as it is now, also after it has ended. Someone who is not in it (any more) gets their
-- own status and nothing else.
create function public.get_group_order(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_member_id uuid;
begin
  select m.id into v_member_id
  from private.group_members m
  join public.guests g on g.id = m.guest_id
  where m.group_id = p_group_id and g.user_id = v_user_id;
  return case
    when v_member_id is null then private.group_error('not_found')
    else private.group_answer(v_member_id)
  end;
end;
$$;

-- The open group the caller is in, or is asking to join; null when there is none.
create function public.get_my_group_order()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_member_id uuid;
begin
  select m.id into v_member_id
  from public.guests g
  join private.group_members m on m.guest_id = g.id and m.status in ('in', 'asking')
  join private.group_orders o on o.id = m.group_id and private.group_status(o) <> 'closed'
  where g.user_id = v_user_id
  order by m.status = 'in' desc, m.asked_at desc nulls last, m.created_at desc
  limit 1;
  return case when v_member_id is not null then private.group_answer(v_member_id) end;
end;
$$;

-- The host lets someone in, or not. Error: 'full', or 'in_another_group' when they went elsewhere
-- meanwhile. Answering someone who no longer asks changes nothing.
create function public.answer_join_request(p_group_id uuid, p_member_id uuid, p_let_in boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
  v_open record;
  v_member private.group_members;
  v_error text;
begin
  if p_let_in is null then
    raise exception 'p_let_in is required' using errcode = '22023';
  end if;
  select m.guest_id into v_guest_id
  from private.group_members m where m.id = p_member_id and m.group_id = p_group_id;
  if v_guest_id is not null then
    perform private.lock_group_guest(v_guest_id);
  end if;
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  select * into v_member
  from private.group_members m where m.id = p_member_id and m.group_id = p_group_id;
  if v_member.guest_id is null or v_member.status <> 'asking' then
    return private.group_answer((v_open.me).id);
  end if;

  if not p_let_in then
    update private.group_members set status = 'declined' where id = v_member.id;
    perform private.touch_group(p_group_id);
    return private.group_answer((v_open.me).id);
  end if;
  v_error := private.admit_to_group(v_open.grp, v_member.guest_id);
  if v_error = 'in_another_group' then
    update private.group_members set status = 'left' where id = v_member.id;
    perform private.touch_group(p_group_id);
  end if;
  return private.group_answer((v_open.me).id, v_error);
end;
$$;

-- Adds a dish, or changes one the caller added. p_line is CartLineInput; p_line_id is made by the
-- phone, and the same one again changes the same line. Errors: 'locked', 'not_yours',
-- 'already_sent', or 'too_many_lines' (50). Whether the dish can be ordered is said when the host
-- checks the order.
create function public.save_group_line(
  p_group_id uuid,
  p_line_id uuid,
  p_line jsonb,
  p_for_everyone boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_me_id uuid;
  v_existing private.group_lines;
  v_error text;
begin
  if p_line_id is null or not private.is_order_line(p_line) then
    raise exception 'A line needs an id, an itemId, a variantId or null, optionIds and a quantity from 1 to 99'
      using errcode = '22023';
  end if;
  select * into v_open from private.open_group(p_group_id, false);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  v_me_id := (v_open.me).id;

  select * into v_existing
  from private.group_lines l where l.group_id = p_group_id and l.id = p_line_id;
  v_error := case
    when v_existing.order_id is not null then 'already_sent'
    when v_existing.member_id <> v_me_id then 'not_yours'
    when private.group_status(v_open.grp) = 'locked' then 'locked'
    when v_existing.id is null and (
      select count(*) from private.group_lines l
      where l.group_id = p_group_id and l.order_id is null
    ) >= 50 then 'too_many_lines'
  end;
  if v_error is not null then
    return private.group_answer(v_me_id, v_error);
  end if;

  insert into private.group_lines as l (group_id, id, member_id, for_everyone, line)
  values (
    p_group_id, p_line_id, v_me_id, coalesce(p_for_everyone, false),
    jsonb_build_object(
      'itemId', p_line -> 'itemId',
      'variantId', p_line -> 'variantId',
      'optionIds', p_line -> 'optionIds',
      'quantity', p_line -> 'quantity',
      'notes', nullif(btrim(p_line ->> 'notes'), '')
    )
  )
  on conflict (group_id, id)
    do update set line = excluded.line, for_everyone = excluded.for_everyone;
  -- Still choosing, then.
  update private.group_members set ready = false where id = v_me_id;
  perform private.touch_group(p_group_id, true);
  return private.group_answer(v_me_id);
end;
$$;

-- Takes a dish out: members their own, the host any, also while checking the order. A line that is
-- not there is already out. Errors: 'locked', 'not_yours' or 'already_sent'.
create function public.remove_group_line(p_group_id uuid, p_line_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_me private.group_members;
  v_line private.group_lines;
  v_error text;
begin
  select * into v_open from private.open_group(p_group_id, false);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  v_me := v_open.me;
  select * into v_line
  from private.group_lines l where l.group_id = p_group_id and l.id = p_line_id;
  if v_line.id is null then
    return private.group_answer(v_me.id);
  end if;
  v_error := case
    when v_line.order_id is not null then 'already_sent'
    when v_me.is_host then null
    when v_line.member_id <> v_me.id then 'not_yours'
    when private.group_status(v_open.grp) = 'locked' then 'locked'
  end;
  if v_error is not null then
    return private.group_answer(v_me.id, v_error);
  end if;

  delete from private.group_lines l where l.group_id = p_group_id and l.id = p_line_id;
  perform private.touch_group(p_group_id, true);
  return private.group_answer(v_me.id);
end;
$$;

-- "I'm ready", or not yet.
create function public.set_group_ready(p_group_id uuid, p_ready boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
begin
  select * into v_open from private.open_group(p_group_id, false);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  if (v_open.me).ready is distinct from coalesce(p_ready, false) then
    update private.group_members set ready = coalesce(p_ready, false) where id = (v_open.me).id;
    perform private.touch_group(p_group_id);
  end if;
  return private.group_answer((v_open.me).id);
end;
$$;

-- The host nudges those who are not ready: { version, kind: 'nudge', member_ids } on the group's
-- topic. Error: 'too_soon' with retry_at (every 30 seconds).
create function public.nudge_group(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_wait constant interval := interval '30 seconds';
  v_open record;
  v_group private.group_orders;
  v_member_ids jsonb;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  v_group := v_open.grp;
  if v_group.nudged_at > now() - c_wait then
    return private.group_answer((v_open.me).id, 'too_soon')
      || jsonb_build_object('retry_at', v_group.nudged_at + c_wait);
  end if;
  select jsonb_agg(m.id order by m.seat) into v_member_ids
  from private.group_members m
  where m.group_id = p_group_id and m.status = 'in' and not m.ready and not m.is_host;
  if v_member_ids is not null then
    update private.group_orders set nudged_at = now() where id = p_group_id;
    perform realtime.send(
      jsonb_build_object('version', v_group.version, 'kind', 'nudge', 'member_ids', v_member_ids),
      'nudge', 'group:' || p_group_id, true
    );
  end if;
  return private.group_answer((v_open.me).id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Checking and sending a round
-- ---------------------------------------------------------------------------------------------

-- The round being chosen, priced: { issues, lines, subtotal_cents } as private.price_order_lines()
-- answers, with line_id in the place of line (null for the whole order) and the member on each line.
create function private.price_group_round(p_group private.group_orders, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants;
  v_refusal text;
  v_ids uuid[];
  v_members uuid[];
  v_everyone boolean[];
  v_lines jsonb;
  v_priced jsonb;
begin
  select * into strict v_restaurant from public.restaurants r where r.id = p_group.restaurant_id;
  v_refusal := private.order_refusal(v_restaurant, p_user_id);
  if v_refusal is not null then
    return jsonb_build_object(
      'issues', jsonb_build_array(jsonb_build_object('line_id', null, 'code', v_refusal)),
      'lines', '[]'::jsonb, 'subtotal_cents', 0
    );
  end if;
  select array_agg(l.id order by l.position), array_agg(l.member_id order by l.position),
    array_agg(l.for_everyone order by l.position), jsonb_agg(l.line order by l.position)
  into v_ids, v_members, v_everyone, v_lines
  from private.group_lines l
  where l.group_id = p_group.id and l.order_id is null;

  v_priced := private.price_order_lines(v_restaurant, coalesce(v_lines, '[]'));
  return jsonb_build_object(
    'issues', coalesce((
      select jsonb_agg((i - 'line') || jsonb_build_object('line_id', v_ids[(i ->> 'line')::int + 1])
        order by n)
      from jsonb_array_elements(v_priced -> 'issues') with ordinality as e (i, n)
    ), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(l || jsonb_build_object(
        'line_id', v_ids[(l ->> 'position')::int + 1],
        'group_member_id', v_members[(l ->> 'position')::int + 1],
        'for_everyone', v_everyone[(l ->> 'position')::int + 1]
      ) order by n)
      from jsonb_array_elements(v_priced -> 'lines') with ordinality as e (l, n)
    ), '[]'::jsonb),
    'subtotal_cents', v_priced -> 'subtotal_cents'
  );
end;
$$;

-- The host checks the order: nobody changes a dish for three minutes, or until it is sent or
-- unlocked. Answers with check: { issues, lines: [{ line_id, unit_price_cents, line_total_cents }],
-- subtotal_cents }, the server's prices and every problem found. Locking again starts the three
-- minutes anew. Error: 'nothing_to_send'.
create function public.lock_group_order(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_priced jsonb;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  if not exists (
    select 1 from private.group_lines l where l.group_id = p_group_id and l.order_id is null
  ) then
    return private.group_answer((v_open.me).id, 'nothing_to_send');
  end if;
  v_priced := private.price_group_round(v_open.grp, (select auth.uid()));
  update private.group_orders set locked_until = now() + interval '3 minutes' where id = p_group_id;
  perform private.touch_group(p_group_id);
  return private.group_answer((v_open.me).id) || jsonb_build_object('check', jsonb_build_object(
    'issues', v_priced -> 'issues',
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'line_id', l -> 'line_id', 'unit_price_cents', l -> 'unit_price_cents',
        'line_total_cents', l -> 'line_total_cents'
      ) order by n)
      from jsonb_array_elements(v_priced -> 'lines') with ordinality as e (l, n)
    ), '[]'::jsonb),
    'subtotal_cents', v_priced -> 'subtotal_cents'
  ));
end;
$$;

-- The host goes back to choosing.
create function public.unlock_group_order(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  if private.group_status(v_open.grp) = 'locked' then
    update private.group_orders set locked_until = null where id = p_group_id;
    perform private.touch_group(p_group_id);
  end if;
  return private.group_answer((v_open.me).id);
end;
$$;

-- The host sends the round to the kitchen: one order, with a member on every line. p_cart_version is
-- the group's cart_version the host checked. Adds order and replayed to the answer; the same
-- p_request_id again answers with the same order. Errors: 'changed' (a dish came, went or changed
-- since), 'nothing_to_send', or 'issues' with issues, as lock_group_order() finds them.
create function public.send_group_order(
  p_group_id uuid,
  p_cart_version int,
  p_request_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_notes text := nullif(btrim(p_notes), '');
  v_member_id uuid;
  v_sent public.orders;
  v_open record;
  v_group private.group_orders;
  v_priced jsonb;
  v_restaurant public.restaurants;
  v_order_id uuid;
begin
  if p_request_id is null or p_cart_version is null then
    raise exception 'p_request_id and p_cart_version are required' using errcode = '22023';
  end if;
  if length(v_notes) > 500 then
    raise exception 'p_notes must be at most 500 characters' using errcode = '22023';
  end if;
  select * into v_open from private.open_group(p_group_id, true);

  -- Sent before: the answer got lost. Also when the group has ended or changed hosts meanwhile.
  select * into v_sent from public.orders o
  where o.user_id = v_user_id and o.idempotency_key = p_request_id::text;
  if v_sent.id is not null then
    if v_sent.group_id is distinct from p_group_id then
      raise exception 'p_request_id belongs to another order' using errcode = '22023';
    end if;
    v_member_id := private.order_member_id(v_sent, v_user_id);
    return private.group_answer(v_member_id) || jsonb_build_object(
      'replayed', true, 'order', private.my_order_json(v_sent.id, v_user_id)
    );
  end if;
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  v_group := v_open.grp;
  v_member_id := (v_open.me).id;

  if v_group.cart_version <> p_cart_version then
    return private.group_answer(v_member_id, 'changed');
  end if;
  if not exists (
    select 1 from private.group_lines l where l.group_id = p_group_id and l.order_id is null
  ) then
    return private.group_answer(v_member_id, 'nothing_to_send');
  end if;
  v_priced := private.price_group_round(v_group, v_user_id);
  if jsonb_array_length(v_priced -> 'issues') > 0 then
    return private.group_answer(v_member_id, 'issues')
      || jsonb_build_object('issues', v_priced -> 'issues');
  end if;

  select * into strict v_restaurant from public.restaurants r where r.id = v_group.restaurant_id;
  v_order_id := private.insert_order(
    v_restaurant, v_user_id, v_group.table_id, v_group.table_label, 'app', v_notes,
    p_request_id::text, v_priced -> 'lines', (v_priced ->> 'subtotal_cents')::bigint, p_group_id,
    (select coalesce(max(o.group_round), 0) + 1 from public.orders o where o.group_id = p_group_id)
  );
  insert into private.group_round_members (order_id, member_id)
  select v_order_id, m.id from private.group_members m
  where m.group_id = p_group_id and m.status = 'in';
  update private.group_lines l set order_id = v_order_id, line = null
  where l.group_id = p_group_id and l.order_id is null;
  update private.group_members m set ready = false where m.group_id = p_group_id and m.ready;
  -- The paper bill will have this round on it too.
  update private.group_orders set locked_until = null, bill_total_cents = null
  where id = p_group_id;
  perform private.touch_group(p_group_id, true);
  return private.group_answer(v_member_id) || jsonb_build_object(
    'replayed', false, 'order', private.my_order_json(v_order_id, v_user_id)
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The bill, the host, and leaving
-- ---------------------------------------------------------------------------------------------

-- How the host splits the payment ('host', 'even' or 'own'), and the paper bill's total, or null to
-- split Abar's own prices. Errors: 'invalid_amount' (1 cent to $5,000), or 'someone_paid' when the
-- way of splitting would change after staff ticked someone as paid.
create function public.set_group_split(
  p_group_id uuid,
  p_split text,
  p_bill_total_cents int default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_error text;
begin
  if p_split is null or p_split not in ('host', 'even', 'own') then
    raise exception 'p_split must be host, even or own' using errcode = '22023';
  end if;
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  v_error := case
    when p_bill_total_cents not between 1 and 500000 then 'invalid_amount'
    when p_split <> (v_open.grp).split and exists (
      select 1 from private.group_members m where m.group_id = p_group_id and m.paid_cents > 0
    ) then 'someone_paid'
  end;
  if v_error is not null then
    return private.group_answer((v_open.me).id, v_error);
  end if;
  update private.group_orders set split = p_split, bill_total_cents = p_bill_total_cents
  where id = p_group_id;
  perform private.touch_group(p_group_id);
  return private.group_answer((v_open.me).id);
end;
$$;

-- Makes someone else who is in the group its host. Error: 'member_not_found'.
create function public.hand_over_group(p_group_id uuid, p_member_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  if not exists (
    select 1 from private.group_members m
    where m.id = p_member_id and m.group_id = p_group_id and m.status = 'in'
  ) then
    return private.group_answer((v_open.me).id, 'member_not_found');
  end if;
  if p_member_id <> (v_open.me).id then
    update private.group_members set is_host = false where id = (v_open.me).id;
    update private.group_members set is_host = true where id = p_member_id;
    -- The new host checks the order for themself.
    update private.group_orders set locked_until = null where id = p_group_id;
    perform private.touch_group(p_group_id);
  end if;
  return private.group_answer((v_open.me).id);
end;
$$;

-- Takes a member out of a group whose row the caller has locked, with their dishes that are not
-- sent yet.
create function private.take_out_of_group(p_member private.group_members, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_had_dishes boolean;
begin
  delete from private.group_lines l
  where l.group_id = p_member.group_id and l.member_id = p_member.id and l.order_id is null;
  v_had_dishes := found;
  update private.group_members
  set status = p_status, ready = false,
      removed_at = case when p_status = 'removed' then now() end
  where id = p_member.id;
  perform private.touch_group(p_member.group_id, v_had_dishes);
end;
$$;

-- The host takes someone out. Someone who is not in the group any more stays out. Error:
-- 'member_not_found' (the host themself too: they leave instead).
create function public.remove_group_member(p_group_id uuid, p_member_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_member private.group_members;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused is not null then
    return v_open.refused;
  end if;
  select * into v_member
  from private.group_members m where m.id = p_member_id and m.group_id = p_group_id;
  if v_member.id is null or v_member.is_host then
    return private.group_answer((v_open.me).id, 'member_not_found');
  end if;
  if v_member.status = 'in' then
    perform private.take_out_of_group(v_member, 'removed');
  end if;
  return private.group_answer((v_open.me).id);
end;
$$;

-- Ends a group whose row the caller has locked.
create function private.end_group(p_group_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from private.group_lines l where l.group_id = p_group_id and l.order_id is null;
  update private.group_orders set closed_at = now(), locked_until = null where id = p_group_id;
  perform private.touch_group(p_group_id, true);
end;
$$;

-- Leaves the group, or stops asking to join it. When the host leaves, whoever came in first after
-- them is the host; when nobody is left, the group ends.
create function public.leave_group_order(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
  v_me private.group_members;
  v_next_id uuid;
begin
  select * into v_open from private.open_group(p_group_id, false);
  v_me := v_open.me;
  if v_me.id is null then
    return v_open.refused;
  end if;
  if private.group_status(v_open.grp) = 'closed' or v_me.status not in ('in', 'asking') then
    return private.group_answer(v_me.id);
  end if;

  perform private.take_out_of_group(v_me, 'left');
  if v_me.is_host then
    select m.id into v_next_id
    from private.group_members m
    where m.group_id = p_group_id and m.status = 'in'
    order by m.seat
    limit 1;
    if v_next_id is null then
      perform private.end_group(p_group_id);
    else
      update private.group_members set is_host = false where id = v_me.id;
      update private.group_members set is_host = true where id = v_next_id;
      update private.group_orders set locked_until = null where id = p_group_id;
    end if;
  end if;
  return private.group_answer(v_me.id);
end;
$$;

-- The host ends the group. What was chosen and not sent is dropped.
create function public.close_group_order(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_open record;
begin
  select * into v_open from private.open_group(p_group_id, true);
  if v_open.refused ->> 'error' = 'closed' then
    return private.group_answer((v_open.me).id);
  elsif v_open.refused is not null then
    return v_open.refused;
  end if;
  perform private.end_group(p_group_id);
  return private.group_answer((v_open.me).id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Points: each guest for what they had
-- ---------------------------------------------------------------------------------------------

drop index public.points_ledger_order_earns_once;
create unique index points_ledger_order_earns_once on public.points_ledger (order_id, guest_id)
  where reason = 'order';

-- As in 20261218180000_staff_redeem, and for a group's round: each guest who had something earns for
-- their part, whoever pays. Guests in the order of their ids, so two rounds served at the same
-- moment wait for each other instead of getting stuck.
create or replace function private.count_served_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
  v_points int;
  v_earner record;
begin
  select r.settings into strict v_settings
  from public.restaurants r
  where r.id = new.restaurant_id;

  for v_earner in
    select new.guest_id, new.subtotal_cents as cents
    where new.group_id is null and new.guest_id is not null
    union all
    select p.guest_id, p.cents
    from private.group_round_parts(new.id) p
    where new.group_id is not null and p.guest_id is not null
    order by 1
  loop
    perform private.record_visit(v_earner.guest_id, new.restaurant_id);
    continue when not private.has_feature(new.restaurant_id, 'loyalty_points');
    v_points := private.points_for_spend(v_settings, v_earner.cents);
    if v_points > 0 then
      insert into public.points_ledger (guest_id, restaurant_id, delta, reason, order_id, created_by)
      values (
        v_earner.guest_id, new.restaurant_id, v_points, 'order', new.id, (select auth.uid())
      )
      on conflict (order_id, guest_id) where reason = 'order' do nothing;
    end if;
  end loop;
  return null;
end;
$$;

drop trigger orders_count_visit on public.orders;
create trigger orders_count_visit
  after update of status on public.orders
  for each row when (
    new.status = 'served' and old.status <> 'served'
    and (new.guest_id is not null or new.group_id is not null)
  )
  execute function private.count_served_order();

-- A typed bill covers orders guest by guest, since a round belongs to several.
alter table private.bill_orders
  add column guest_id uuid references public.guests (id) on delete cascade;
update private.bill_orders bo set guest_id = b.guest_id from public.bills b where b.id = bo.bill_id;
delete from private.bill_orders where guest_id is null;
alter table private.bill_orders
  drop constraint bill_orders_pkey,
  add primary key (order_id, guest_id);
create index bill_orders_guest_idx on private.bill_orders (guest_id);

-- What was ordered with Abar that belongs on a bill typed now, guest by guest: from this visit (the
-- four hours that also tell one visit from the next), not cancelled, and not on an earlier bill. With
-- p_table, also what the others at the guest's table had in their group.
drop function private.orders_for_bill(uuid, uuid);
create function private.orders_for_bill(p_guest_id uuid, p_restaurant_id uuid, p_table boolean)
returns table (order_id uuid, guest_id uuid, cents int)
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select o.*
    from public.orders o
    where o.restaurant_id = p_restaurant_id
      and o.status <> 'cancelled'
      and o.created_at > now() - interval '4 hours'
  ),
  had as (
    select o.id, o.guest_id, o.subtotal_cents as cents
    from recent o
    where o.group_id is null and o.guest_id = p_guest_id
    union all
    select o.id, p.guest_id, p.cents
    from recent o
    join private.group_members me
      on me.group_id = o.group_id and me.guest_id = p_guest_id and me.seat is not null
    cross join lateral private.group_round_parts(o.id) p
    where p.guest_id = p_guest_id or (p_table and p.guest_id is not null)
  )
  select h.id, h.guest_id, h.cents
  from had h
  where not exists (
    select 1 from private.bill_orders b where b.order_id = h.id and b.guest_id = h.guest_id
  )
$$;

-- Whose account code this is, before their bill is typed: { ok: true, guest, order_cents,
-- table_order_cents, recent_bill }. order_cents is what comes off a bill for this guest alone, and
-- table_order_cents off one for their whole table, or null when nobody else at their table ordered in
-- a group with them; recent_bill is one already typed on this visit. Else { ok: false, error }:
-- 'signed_out', 'locked', 'rate_limited' with retry_at, or 'not_found'. Looking changes nothing for
-- the guest.
create or replace function public.find_guest(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_found record;
  v_guest public.guests;
  v_restaurant public.restaurants;
  v_here public.guest_restaurants;
begin
  select * into v_found from private.open_guest(p_code);
  if v_found.refused is not null then
    return v_found.refused;
  end if;
  v_guest := v_found.guest;
  v_restaurant := v_found.restaurant;
  select * into v_here
  from public.guest_restaurants gr
  where gr.guest_id = v_guest.id and gr.restaurant_id = v_restaurant.id;

  return jsonb_build_object(
    'ok', true,
    'guest', jsonb_build_object(
      'first_name', v_guest.first_name,
      -- Null for someone who has not been here with Abar before.
      'joined_at', v_here.first_seen_at,
      'visit_number', greatest(
        coalesce(v_here.visit_count, 0)
          + case when private.is_new_visit(v_here.last_visit_at, v_restaurant.timezone)
            then 1 else 0 end,
        1
      ),
      'points_balance', coalesce(v_here.points_balance, 0)
    ),
    'order_cents', (
      select coalesce(sum(o.cents), 0)
      from private.orders_for_bill(v_guest.id, v_restaurant.id, false) o
    ),
    'table_order_cents', (
      select sum(o.cents)
      from private.orders_for_bill(v_guest.id, v_restaurant.id, true) o
      having bool_or(o.guest_id <> v_guest.id)
    ),
    'recent_bill', private.recent_bill_json(v_guest.id, v_restaurant.id)
  );
end;
$$;

-- Gives a guest the points for a bill, before tax and tip, less what was ordered through Abar on
-- this visit: their own orders, or with p_for_table their whole table's, since everyone in a group
-- earns for what they had, whoever pays. { ok: true, bill }. The same p_request_id again gives the
-- same answer and no more points. Else { ok: false, error } as find_guest(), and 'invalid_amount',
-- 'no_points' (the restaurant gives none, or nothing is left to give them for), or 'confirm_again'
-- with recent_bill when this visit has a bill already and the caller has not said this is another
-- one.
drop function public.add_bill(text, int, uuid, boolean);
create function public.add_bill(
  p_code text,
  p_amount_cents int,
  p_request_id uuid,
  p_again boolean default false,
  p_for_table boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_found record;
  v_device public.devices;
  v_staff public.staff;
  v_restaurant public.restaurants;
  v_guest public.guests;
  v_bill public.bills;
  v_recent jsonb;
  v_covered jsonb;
  v_order_cents int;
  v_points int;
begin
  if p_request_id is null then
    raise exception 'p_request_id is required' using errcode = '22023';
  end if;
  select * into v_found from private.open_guest(p_code);
  if v_found.refused is not null then
    return v_found.refused;
  end if;
  v_device := v_found.device;
  v_staff := v_found.staff;
  v_restaurant := v_found.restaurant;
  v_guest := v_found.guest;
  -- One bill at a time per guest and restaurant, whichever screen it is typed on.
  perform pg_advisory_xact_lock(hashtextextended('bill:' || v_restaurant.id || v_guest.id, 0));

  select * into v_bill
  from public.bills b
  where b.restaurant_id = v_restaurant.id and b.request_id = p_request_id;
  if found then
    if v_bill.guest_id is distinct from v_guest.id then
      raise exception 'p_request_id belongs to another bill' using errcode = '22023';
    end if;
    return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
  end if;

  if p_amount_cents is null or p_amount_cents not between 1 and 500000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;
  v_recent := private.recent_bill_json(v_guest.id, v_restaurant.id);
  if v_recent is not null and p_again is not true then
    return jsonb_build_object('ok', false, 'error', 'confirm_again', 'recent_bill', v_recent);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('order_id', o.order_id, 'guest_id', o.guest_id)), '[]'),
    coalesce(sum(o.cents), 0)
  into v_covered, v_order_cents
  from private.orders_for_bill(v_guest.id, v_restaurant.id, coalesce(p_for_table, false)) o;
  v_points := case when private.has_feature(v_restaurant.id, 'loyalty_points')
    then private.points_for_spend(v_restaurant.settings, p_amount_cents - v_order_cents)
    else 0 end;
  if v_points = 0 then
    return jsonb_build_object('ok', false, 'error', 'no_points');
  end if;

  insert into public.bills (
    restaurant_id, guest_id, staff_id, device_id, request_id, amount_cents, order_cents, currency,
    points
  ) values (
    v_restaurant.id, v_guest.id, v_staff.id, v_device.id, p_request_id, p_amount_cents,
    v_order_cents, v_restaurant.currency, v_points
  ) returning * into v_bill;
  -- Two bills at one table may be typed at the same moment: what the other one took stays with it.
  insert into private.bill_orders (order_id, guest_id, bill_id)
  select c.order_id, c.guest_id, v_bill.id
  from jsonb_to_recordset(v_covered) as c (order_id uuid, guest_id uuid)
  order by c.order_id, c.guest_id
  on conflict do nothing;
  insert into public.points_ledger (guest_id, restaurant_id, delta, reason, bill_id, created_by)
  values (v_guest.id, v_restaurant.id, v_points, 'bill', v_bill.id, (select auth.uid()));
  perform private.record_visit(v_guest.id, v_restaurant.id);
  update public.staff set last_used_at = now() where id = v_staff.id;

  return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Telling everyone in a group how their order is going
-- ---------------------------------------------------------------------------------------------

-- As in 20261222090000_order_alerts. A group's round goes to everyone who was there when it was sent
-- and is still in the group; pager is true for the phones that should ring when it is ready: the
-- guest who ordered alone, or the group's host.
create or replace function public.begin_order_alert(p_order_id uuid, p_status public.order_status)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  -- Each guest's latest phones. With 20 guests this stays under the 100 Expo takes at once.
  v_max_phones int;
  v_phones jsonb;
begin
  if p_status is null or p_status not in ('accepted', 'ready', 'cancelled') then
    return null;
  end if;
  select * into v_order from public.orders o where o.id = p_order_id and o.status = p_status;
  if not found then
    return null;
  end if;
  v_max_phones := case when v_order.group_id is null then 10 else 4 end;

  select jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'token', p.expo_push_token,
      'platform', p.platform,
      'app_version', p.app_version,
      'pager', p.pager
    ) order by p.last_seen_at desc, p.id
  )
  into v_phones
  from (
    select t.id, t.expo_push_token, t.platform, t.app_version, t.last_seen_at, w.pager,
      row_number() over (partition by t.user_id order by t.last_seen_at desc, t.id) as n
    from (
      select v_order.user_id as user_id, true as pager where v_order.group_id is null
      union all
      select g.user_id, m.is_host
      from private.group_round_members rm
      join private.group_members m on m.id = rm.member_id and m.status = 'in'
      join public.guests g on g.id = m.guest_id
      where rm.order_id = v_order.id
    ) w
    join public.push_tokens t on t.user_id = w.user_id and t.disabled_at is null
  ) p
  where p.n <= v_max_phones;
  if v_phones is null then
    return null;
  end if;

  insert into private.order_alerts (order_id, status) values (v_order.id, p_status)
  on conflict do nothing;
  if not found then
    return null;
  end if;

  return (
    select jsonb_build_object(
      'order_id', v_order.id,
      'status', p_status,
      'daily_number', v_order.daily_number,
      'restaurant_name', r.name,
      'phones', v_phones
    )
    from public.restaurants r
    where r.id = v_order.restaurant_id
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Comments and function privileges
-- ---------------------------------------------------------------------------------------------

comment on table private.group_orders is
  'Friends at one table ordering together: one row per group, with how they split the payment.';
comment on table private.group_members is
  'Who is in a group, was in it, or asked to be.';
comment on table private.group_lines is
  'The dishes of the round a group is choosing, and the ids of those already sent.';
comment on table private.group_round_members is
  'Who was in a group when each round was sent.';
comment on function public.start_group_order(text, uuid, uuid) is
  'Starts a group order at a table, with the caller as its host (GroupResult). Once per request.';
comment on function public.find_table_groups(uuid) is
  'The open groups at a table, for a guest who scanned its code: when each started, and nothing about who is in it.';
comment on function public.join_group_order(text) is
  'Joins a group with the code in its host''s link (GroupResult).';
comment on function public.ask_to_join_group(uuid) is
  'Asks a group''s host to be let in, after scanning the table''s code (GroupResult).';
comment on function public.answer_join_request(uuid, uuid, boolean) is
  'The host lets in someone who asked, or not (GroupResult).';
comment on function public.get_group_order(uuid) is
  'A group as the caller, one of its members, sees it (GroupResult).';
comment on function public.get_my_group_order() is
  'The open group the caller is in or asking to join (GroupResult), or null.';
comment on function public.save_group_line(uuid, uuid, jsonb, boolean) is
  'Adds a dish to the group''s shared order, or changes one the caller added (GroupResult).';
comment on function public.remove_group_line(uuid, uuid) is
  'Takes a dish out of the group''s shared order: members their own, the host any (GroupResult).';
comment on function public.set_group_ready(uuid, boolean) is
  'Says whether the caller is done choosing (GroupResult).';
comment on function public.nudge_group(uuid) is
  'The host nudges the members who are not ready, over Realtime (GroupResult).';
comment on function public.lock_group_order(uuid) is
  'The host checks the round: locks it for three minutes and prices it (LockGroupResult).';
comment on function public.unlock_group_order(uuid) is
  'The host goes back to choosing (GroupResult).';
comment on function public.send_group_order(uuid, int, uuid, text) is
  'The host sends the round to the kitchen as one order with a member on each line (SendGroupResult). Once per request.';
comment on function public.set_group_split(uuid, text, int) is
  'The host says how the group splits the payment, and the paper bill''s total (GroupResult).';
comment on function public.hand_over_group(uuid, uuid) is
  'Makes another member the host (GroupResult).';
comment on function public.remove_group_member(uuid, uuid) is
  'The host takes someone out of the group (GroupResult).';
comment on function public.leave_group_order(uuid) is
  'The caller leaves the group, or stops asking to join it (GroupResult).';
comment on function public.close_group_order(uuid) is
  'The host ends the group (GroupResult).';
comment on function public.add_bill(text, int, uuid, boolean, boolean) is
  'On an unlocked Orders screen: gives a guest the points for a bill, for themself or their whole table, once per request.';
comment on function public.begin_order_alert(uuid, public.order_status) is
  'Service role only. The phones to tell that an order is accepted, ready or cancelled, with what to say and which of them ring; null when there is nothing to send. Answers once per order and step, so a guest is never told twice.';

revoke all on function private.order_refusal(public.restaurants, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.price_order_lines(public.restaurants, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.insert_order(
  public.restaurants, uuid, uuid, text, public.order_channel, text, text, jsonb, bigint, uuid, int
)
  from public, anon, authenticated, service_role;
revoke all on function private.group_round_parts(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.group_bill_parts(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.order_json_as(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.order_member_id(public.orders, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.my_order_json(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.group_idle_time()
  from public, anon, authenticated, service_role;
revoke all on function private.group_status(private.group_orders)
  from public, anon, authenticated, service_role;
revoke all on function private.group_restaurant(uuid) from public, anon, authenticated, service_role;
revoke all on function private.group_json(private.group_orders, private.group_members)
  from public, anon, authenticated, service_role;
revoke all on function private.group_answer(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function private.group_error(text)
  from public, anon, authenticated, service_role;
revoke all on function private.broadcast_group(uuid, int)
  from public, anon, authenticated, service_role;
revoke all on function private.touch_group(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.touch_order_group()
  from public, anon, authenticated, service_role;
revoke all on function private.signed_up_guest_id()
  from public, anon, authenticated, service_role;
revoke all on function private.lock_group_guest(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.open_group_member(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.group_is_full(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function private.admit_to_group(private.group_orders, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.open_group(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.price_group_round(private.group_orders, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.take_out_of_group(private.group_members, text)
  from public, anon, authenticated, service_role;
revoke all on function private.end_group(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.orders_for_bill(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.start_group_order(text, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.find_table_groups(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.join_group_order(text)
  from public, anon, authenticated, service_role;
revoke all on function public.ask_to_join_group(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.answer_join_request(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.get_group_order(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_group_order()
  from public, anon, authenticated, service_role;
revoke all on function public.save_group_line(uuid, uuid, jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.remove_group_line(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.set_group_ready(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.nudge_group(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.lock_group_order(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.unlock_group_order(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.send_group_order(uuid, int, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.set_group_split(uuid, text, int)
  from public, anon, authenticated, service_role;
revoke all on function public.hand_over_group(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.remove_group_member(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.leave_group_order(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.close_group_order(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.add_bill(text, int, uuid, boolean, boolean)
  from public, anon, authenticated, service_role;

grant execute on function public.start_group_order(text, uuid, uuid) to authenticated;
grant execute on function public.find_table_groups(uuid) to authenticated;
grant execute on function public.join_group_order(text) to authenticated;
grant execute on function public.ask_to_join_group(uuid) to authenticated;
grant execute on function public.answer_join_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.get_group_order(uuid) to authenticated;
grant execute on function public.get_my_group_order() to authenticated;
grant execute on function public.save_group_line(uuid, uuid, jsonb, boolean) to authenticated;
grant execute on function public.remove_group_line(uuid, uuid) to authenticated;
grant execute on function public.set_group_ready(uuid, boolean) to authenticated;
grant execute on function public.nudge_group(uuid) to authenticated;
grant execute on function public.lock_group_order(uuid) to authenticated;
grant execute on function public.unlock_group_order(uuid) to authenticated;
grant execute on function public.send_group_order(uuid, int, uuid, text) to authenticated;
grant execute on function public.set_group_split(uuid, text, int) to authenticated;
grant execute on function public.hand_over_group(uuid, uuid) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.leave_group_order(uuid) to authenticated;
grant execute on function public.close_group_order(uuid) to authenticated;
grant execute on function public.add_bill(text, int, uuid, boolean, boolean) to authenticated;
