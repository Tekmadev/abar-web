-- W6: the restaurant's Orders screen (build plan section 11).
--
-- A tablet becomes a restaurant's Orders screen once an owner or manager signs in on it. The
-- website asks start_device_pairing() for a one-time code as the owner, signs the tablet in with
-- an anonymous Supabase session of its own, and redeems the code as that session with
-- complete_device_pairing(). From then on the device is that session (devices.auth_user_id): it
-- reads its restaurant's board with get_orders_board(), moves orders along with
-- set_order_status(), and hears new orders on the restaurant's private Realtime topic. It reads
-- nothing else, and revoking the device (devices.revoked_at) ends all of it at once.

-- ---------------------------------------------------------------------------------------------
-- Devices are sessions
-- ---------------------------------------------------------------------------------------------

-- W1 planned a device token of Abar's own. An anonymous Supabase session does the same job and
-- also works with Realtime, so a device signed in by this phase has no token hash.
alter table public.devices
  add column auth_user_id uuid unique references auth.users (id) on delete cascade,
  alter column device_token_hash drop not null,
  add constraint devices_signed_in check (auth_user_id is not null or device_token_hash is not null);

comment on column public.devices.auth_user_id is
  'The anonymous Supabase session that is this Orders screen (W6). Never readable by clients.';

-- The active device the caller is, if any.
create function private.current_device()
returns public.devices
language sql
stable
security definer
set search_path = ''
as $$
  select d.*
  from public.devices d
  where d.auth_user_id = (select auth.uid())
    and d.revoked_at is null
$$;

-- Whether the caller's token is an anonymous session (Supabase sets the claim on every token).
create function private.is_anonymous_session()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
$$;

-- ---------------------------------------------------------------------------------------------
-- Pairing a tablet
-- ---------------------------------------------------------------------------------------------

-- One-time codes from start_device_pairing(), kept only as hashes for ten minutes. Clients never
-- read this table: both steps run in the website's server code.
create table private.device_pairings (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 60),
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index device_pairings_restaurant_idx on private.device_pairings (restaurant_id);

alter table private.device_pairings enable row level security;
revoke all on table private.device_pairings from public, anon, authenticated;

-- The restaurants the signed-in person runs (owner or manager), for choosing which one a tablet
-- shows. Anonymous sessions run none.
create function public.get_managed_restaurants()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'slug', r.slug,
      'name', r.name,
      'status', r.status,
      'logo_path', r.logo_path,
      'role', m.role
    ) order by r.name, r.id
  ), '[]'::jsonb)
  from public.restaurant_members m
  join public.restaurants r on r.id = m.restaurant_id
  where m.user_id = (select auth.uid())
    and not (select private.is_anonymous_session())
$$;

-- Step one, as the owner or manager: a code that turns one session into this restaurant's Orders
-- screen within ten minutes. 64 hex characters, from 32 random bytes.
create function public.start_device_pairing(p_restaurant_id uuid, p_label text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_code text;
begin
  if (select auth.uid()) is null
    or private.is_anonymous_session()
    or not private.is_member(p_restaurant_id)
  then
    raise exception 'Only the restaurant''s owner or a manager can set up an Orders screen'
      using errcode = '42501';
  end if;
  if length(v_label) not between 1 and 60 then
    raise exception 'A screen''s name has 1 to 60 characters' using errcode = '22023';
  end if;

  delete from private.device_pairings where expires_at < now() - interval '1 day';

  v_code := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.device_pairings (code_hash, restaurant_id, label, created_by, expires_at)
  values (
    encode(extensions.digest(v_code, 'sha256'), 'hex'), p_restaurant_id, v_label,
    (select auth.uid()), now() + interval '10 minutes'
  );
  return v_code;
end;
$$;

-- Step two, as the tablet's own anonymous session: redeems the code once and makes the session a
-- device of the restaurant. { ok: true, device } or { ok: false, error }, where error is
-- 'not_anonymous' (only a session made for the tablet can become one), 'already_paired' or
-- 'expired' (used, out of time, unknown, or its owner no longer runs the restaurant).
create function public.complete_device_pairing(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_pairing private.device_pairings;
  v_device public.devices;
begin
  if v_user_id is null or not private.is_anonymous_session() then
    return jsonb_build_object('ok', false, 'error', 'not_anonymous');
  end if;
  if exists (select 1 from public.devices d where d.auth_user_id = v_user_id) then
    return jsonb_build_object('ok', false, 'error', 'already_paired');
  end if;
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  select * into v_pairing
  from private.device_pairings p
  where p.code_hash = encode(extensions.digest(p_code, 'sha256'), 'hex')
    and p.used_at is null
    and p.expires_at > now()
  for update;

  if not found or not exists (
    select 1 from public.restaurant_members m
    where m.restaurant_id = v_pairing.restaurant_id
      and m.user_id = v_pairing.created_by
      and m.role in ('owner', 'manager')
  ) then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  update private.device_pairings set used_at = now() where code_hash = v_pairing.code_hash;

  insert into public.devices (restaurant_id, label, auth_user_id, created_by, last_seen_at)
  values (v_pairing.restaurant_id, v_pairing.label, v_user_id, v_pairing.created_by, now())
  returning * into v_device;

  insert into public.audit_log (restaurant_id, actor_user_id, actor_device_id, action,
    target_table, target_id, details)
  values (v_device.restaurant_id, v_pairing.created_by, v_device.id, 'device.paired', 'devices',
    v_device.id, jsonb_build_object('label', v_device.label));

  return jsonb_build_object(
    'ok', true,
    'device', jsonb_build_object(
      'id', v_device.id, 'restaurant_id', v_device.restaurant_id, 'label', v_device.label
    )
  );
end;
$$;

-- "Sign out this screen", from the screen itself. Members revoke any of their devices through
-- the devices table.
create function public.leave_orders_screen()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
begin
  if v_device.id is null then
    return false;
  end if;
  update public.devices set revoked_at = now() where id = v_device.id;
  insert into public.audit_log (restaurant_id, actor_user_id, actor_device_id, action,
    target_table, target_id)
  values (v_device.restaurant_id, (select auth.uid()), v_device.id, 'device.left', 'devices',
    v_device.id);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The board
-- ---------------------------------------------------------------------------------------------

-- What an Orders screen shows, or null when the caller is not an active device (never paired,
-- or signed out since). Active orders are the ones still to finish from the last day, oldest
-- first, as a kitchen works through them (a new order joins at the end, so the cards already on
-- screen stay put); done orders are today's served and cancelled ones (the restaurant's local day), the
-- last 100 of them, with the day's count. server_time lets the screen show ages ("3 min") with
-- the database's clock. Each order is shaped like get_my_order()'s (PlacedOrder).
create function public.get_orders_board()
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
    'server_time', now()
  );
end;
$$;

-- Moves one order along, as an Orders screen of its restaurant or as one of its members.
-- p_from is the status the screen showed, so two screens tapping at once cannot both act:
-- { ok: true, order } or { ok: false, error, order? }, where error is 'not_found' (no such order
-- for the caller), 'changed' (it moved on meanwhile; order is how it is now), 'not_allowed' (not
-- a step from p_from, ORDER_TRANSITIONS in the shared package) or 'reason_required' (cancelling
-- needs a reason of 1 to 200 characters for the diner).
create function public.set_order_status(
  p_order_id uuid,
  p_from public.order_status,
  p_to public.order_status,
  p_reason text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
  v_order public.orders;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found
    or not (
      coalesce(v_order.restaurant_id = v_device.restaurant_id, false)
      or (not private.is_anonymous_session() and private.is_member(v_order.restaurant_id))
    )
  then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_order.status <> p_from then
    return jsonb_build_object('ok', false, 'error', 'changed', 'order', private.order_json(v_order.id));
  end if;
  if p_to is null or not private.is_valid_order_transition(p_from, p_to) then
    return jsonb_build_object(
      'ok', false, 'error', 'not_allowed', 'order', private.order_json(v_order.id)
    );
  end if;
  if p_to = 'cancelled' and (v_reason is null or length(v_reason) > 200) then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  -- record_order_event() reads the device from here (order_events.actor_device_id).
  if v_device.id is not null then
    perform set_config('abar.actor_device_id', v_device.id::text, true);
  end if;

  update public.orders
  set status = p_to,
      cancel_reason = case when p_to = 'cancelled' then v_reason end
  where id = v_order.id;

  return jsonb_build_object('ok', true, 'order', private.order_json(v_order.id));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Realtime: an Orders screen hears its restaurant's topic
-- ---------------------------------------------------------------------------------------------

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
      where o.id = substr(p_topic, 7)::uuid and o.user_id = v_user_id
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
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.current_device() from public, anon, authenticated, service_role;
revoke all on function private.is_anonymous_session() from public, anon, authenticated, service_role;
revoke all on function public.get_managed_restaurants() from public, anon, authenticated, service_role;
revoke all on function public.start_device_pairing(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.complete_device_pairing(text)
  from public, anon, authenticated, service_role;
revoke all on function public.leave_orders_screen() from public, anon, authenticated, service_role;
revoke all on function public.get_orders_board() from public, anon, authenticated, service_role;
revoke all on function public.set_order_status(uuid, public.order_status, public.order_status, text)
  from public, anon, authenticated, service_role;

grant execute on function public.get_managed_restaurants() to authenticated;
grant execute on function public.start_device_pairing(uuid, text) to authenticated;
grant execute on function public.complete_device_pairing(text) to authenticated;
grant execute on function public.leave_orders_screen() to authenticated;
grant execute on function public.get_orders_board() to authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, public.order_status, text)
  to authenticated;
