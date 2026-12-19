-- Groups on the Orders screen (phase W6c-2, docs/GROUP_ORDERING.md): the board also lists each
-- table's group with its bill, staff tick off who has paid, and they close the group when the table
-- leaves. No money moves through Abar: a tick is a note for the staff.

-- ---------------------------------------------------------------------------------------------
-- When a group leaves the screen
-- ---------------------------------------------------------------------------------------------

-- A group the host ended stays on the screen, since its bill may still be open. Staff take it off.
alter table private.group_orders add column cleared_at timestamptz;

comment on column private.group_orders.cleared_at is
  'When staff closed the group on the Orders screen, which takes its bill off the screen.';

-- From its first round until staff close it, or until nothing has changed in it for as long as a
-- group stays open (private.group_idle_time).
create function private.group_on_board(p_group private.group_orders)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_group.cleared_at is null
    and p_group.last_change_at + private.group_idle_time() > now()
    and exists (
      select 1 from public.orders o where o.group_id = p_group.id and o.status <> 'cancelled'
    )
$$;

-- BoardGroup in the shared package: what a member reads, without the dishes being chosen, the
-- link's code and who is asking to join.
create function private.board_group_json(p_group private.group_orders)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g -> 'id',
    'status', g -> 'status',
    'started_at', g -> 'started_at',
    'table_label', g -> 'table_label',
    'host', g -> 'host',
    'members', g -> 'members',
    'rounds', g -> 'rounds',
    'bill', g -> 'bill'
  )
  from private.group_json(p_group, null::private.group_members) g
$$;

-- ---------------------------------------------------------------------------------------------
-- The board, with its groups
-- ---------------------------------------------------------------------------------------------

-- As in 20261216090000_orders_screen, and the groups in the order they started.
create or replace function public.get_orders_board()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
  v_restaurant public.restaurants;
  v_today date;
begin
  if v_device.id is null then
    return null;
  end if;

  select * into strict v_restaurant from public.restaurants r where r.id = v_device.restaurant_id;
  v_today := (now() at time zone v_restaurant.timezone)::date;

  update public.devices d
  set last_seen_at = now()
  where d.id = v_device.id
    and (d.last_seen_at is null or d.last_seen_at < now() - interval '1 minute');

  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', v_restaurant.id,
      'slug', v_restaurant.slug,
      'name', v_restaurant.name,
      'logo_path', v_restaurant.logo_path,
      'theme', v_restaurant.theme,
      'timezone', v_restaurant.timezone,
      'currency', v_restaurant.currency
    ),
    'device', jsonb_build_object('id', v_device.id, 'label', v_device.label),
    'active', coalesce((
      select jsonb_agg(private.order_json(o.id) order by o.created_at, o.id)
      from public.orders o
      where o.restaurant_id = v_restaurant.id
        and o.status in ('new', 'accepted', 'preparing', 'ready')
        and o.created_at > now() - interval '1 day'
    ), '[]'::jsonb),
    'done', coalesce((
      select jsonb_agg(private.order_json(d.id) order by d.updated_at desc, d.id)
      from (
        select o.id, o.updated_at
        from public.orders o
        where o.restaurant_id = v_restaurant.id
          and o.local_date = v_today
          and o.status in ('served', 'cancelled')
        order by o.updated_at desc, o.id
        limit 100
      ) d
    ), '[]'::jsonb),
    'done_count', (
      select count(*)
      from public.orders o
      where o.restaurant_id = v_restaurant.id
        and o.local_date = v_today
        and o.status in ('served', 'cancelled')
    ),
    'groups', coalesce((
      select jsonb_agg(private.board_group_json(g) order by g.created_at, g.id)
      from private.group_orders g
      where g.restaurant_id = v_restaurant.id
        and g.last_change_at > now() - private.group_idle_time()
        and private.group_on_board(g)
    ), '[]'::jsonb),
    'server_time', now()
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What staff do with a group
-- ---------------------------------------------------------------------------------------------

-- The group, locked, when it is on the board of the caller: an active Orders screen of its
-- restaurant, or someone who runs it. Null otherwise.
create function private.open_board_group(p_group_id uuid)
returns private.group_orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
  v_group private.group_orders;
begin
  select * into v_group from private.group_orders g where g.id = p_group_id for update;
  if v_group.id is null
    or not private.group_on_board(v_group)
    or not (
      coalesce(v_group.restaurant_id = v_device.restaurant_id, false)
      or (not private.is_anonymous_session() and private.is_member(v_group.restaurant_id))
    )
  then
    return null;
  end if;
  return v_group;
end;
$$;

-- Ticks a guest's part as paid, or takes the tick back with a null p_cents. p_cents is the part as
-- the screen showed it, so a tick never covers a round that came in meanwhile. Answers { ok, group }
-- or { ok: false, error }: 'not_found', 'member_not_found' or 'changed', the last with the group.
create function public.set_group_member_paid(p_group_id uuid, p_member_id uuid, p_cents int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group private.group_orders;
  v_part bigint;
begin
  if p_cents <= 0 then
    raise exception 'p_cents must be more than 0, or null' using errcode = '22023';
  end if;
  v_group := private.open_board_group(p_group_id);
  if v_group.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select p.cents into v_part
  from private.group_bill_parts(v_group.id) p where p.member_id = p_member_id;
  if v_part is null then
    return jsonb_build_object('ok', false, 'error', 'member_not_found');
  elsif p_cents <> v_part then
    return jsonb_build_object(
      'ok', false, 'error', 'changed', 'group', private.board_group_json(v_group)
    );
  end if;

  update private.group_members m set paid_cents = p_cents
  where m.id = p_member_id and m.paid_cents is distinct from p_cents;
  if found then
    perform private.touch_group(v_group.id);
  end if;
  return jsonb_build_object('ok', true, 'group', private.board_group_json(v_group));
end;
$$;

-- The table has left: ends the group for its guests and takes its bill off the screen. Rounds the
-- kitchen still has go on as they are. Answers { ok } or { ok: false, error: 'not_found' }.
create function public.close_group_from_screen(p_group_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group private.group_orders := private.open_board_group(p_group_id);
begin
  if v_group.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_group.closed_at is null then
    perform private.end_group(v_group.id);
  end if;
  update private.group_orders set cleared_at = now() where id = v_group.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Live updates for the screen
-- ---------------------------------------------------------------------------------------------

-- A group's rounds already reach the screen as orders. This tells it about the rest of the bill:
-- how it is split, the typed total, who has paid, a new host, and the end. Choosing dishes sends
-- nothing here.
create function private.tell_board_about_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_id uuid := case tg_table_name
    when 'group_orders' then to_jsonb(new) ->> 'id' else to_jsonb(new) ->> 'group_id'
  end;
begin
  if exists (select 1 from public.orders o where o.group_id = v_group_id) then
    perform realtime.send(
      jsonb_build_object('group_id', v_group_id), 'group', 'orders:' || new.restaurant_id, true
    );
  end if;
  return null;
end;
$$;

create trigger group_orders_tell_board
  after update on private.group_orders
  for each row
  when (
    (old.split, old.bill_total_cents, old.closed_at, old.cleared_at)
      is distinct from (new.split, new.bill_total_cents, new.closed_at, new.cleared_at)
  )
  execute function private.tell_board_about_group();

create trigger group_members_tell_board
  after update on private.group_members
  for each row
  when ((old.paid_cents, old.is_host) is distinct from (new.paid_cents, new.is_host))
  execute function private.tell_board_about_group();

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.group_on_board(private.group_orders)
  from public, anon, authenticated, service_role;
revoke all on function private.board_group_json(private.group_orders)
  from public, anon, authenticated, service_role;
revoke all on function private.open_board_group(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.tell_board_about_group()
  from public, anon, authenticated, service_role;
revoke all on function public.set_group_member_paid(uuid, uuid, int)
  from public, anon, authenticated, service_role;
revoke all on function public.close_group_from_screen(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.set_group_member_paid(uuid, uuid, int) to authenticated;
grant execute on function public.close_group_from_screen(uuid) to authenticated;
