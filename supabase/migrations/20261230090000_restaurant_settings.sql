-- W9: the settings page of the dashboard (design brief C10): whether guests order through Abar,
-- the Orders screens that are signed in, closing for a while, and deleting a restaurant.
--
-- * The details, the logo and the colors are saved as before, through the column grants.
-- * Closing for a while is the status `paused`: guests still see the menu and keep their rewards
--   and points, and nothing new starts (private.order_refusal, claim_welcome and the others ask
--   for `live`). Orders already sent are finished as usual.
-- * Deleting hides. The restaurant becomes a draft that nobody runs, so every function for guests
--   leaves it out, its codes lead nowhere and its screens are signed out. Its rows stay: consents,
--   orders, points and the audit log are records that are never deleted (they refuse it), and a
--   restaurant deleted by mistake can be brought back by hand (docs/RUNBOOK.md).

-- ---------------------------------------------------------------------------------------------
-- A deleted restaurant
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants
  add column deleted_at timestamptz,
  add constraint restaurants_deleted_is_hidden check (deleted_at is null or status = 'draft');

comment on column public.restaurants.deleted_at is
  'When its owner deleted it (delete_restaurant). It is then a draft without members: nobody sees it.';

-- As before, but nobody runs a deleted restaurant: its last owner leaves with it.
create or replace function private.keep_one_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid := old.restaurant_id;
begin
  if tg_op = 'UPDATE' and new.role = 'owner' and new.restaurant_id = old.restaurant_id then
    return new;
  end if;
  if old.role = 'owner'
    and exists (
      select 1 from public.restaurants r where r.id = v_restaurant_id and r.deleted_at is null
    )
    and not exists (
      select 1 from public.restaurant_members m
      where m.restaurant_id = v_restaurant_id
        and m.role = 'owner'
        and m.id <> old.id
    )
  then
    raise exception 'A restaurant needs at least one owner'
      using errcode = '23514', hint = 'Add another owner first.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What the settings page shows
-- ---------------------------------------------------------------------------------------------

-- Orders the kitchen is still at, and tables whose group has not settled its bill: what an Orders
-- screen shows as open (get_orders_board).
create function private.has_open_orders(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where o.restaurant_id = p_restaurant_id
      and o.status in ('new', 'accepted', 'preparing', 'ready')
      and o.created_at > now() - interval '1 day'
  ) or exists (
    select 1 from private.group_orders g
    where g.restaurant_id = p_restaurant_id and private.group_on_board(g)
  )
$$;

create function private.settings_json(p_restaurant_id uuid)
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
    'takes_orders', r.ordering_mode <> 'loyalty_only',
    'order_url', r.external_order_url,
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

create function private.settings_refusal(p_error text)
returns jsonb
language sql
immutable
set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;

create function private.settings_saved(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$ select jsonb_build_object('ok', true, 'settings', private.settings_json(p_restaurant_id)) $$;

create function public.get_restaurant_settings(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return private.settings_json(p_restaurant_id);
end;
$$;

comment on function public.get_restaurant_settings(uuid) is
  'How guests order, the Orders screens signed in, and what deleting the restaurant would take from its guests. For its members.';

-- ---------------------------------------------------------------------------------------------
-- Changing it
-- ---------------------------------------------------------------------------------------------

-- Whether guests order through Abar. Without, they get the menu, the rewards and a link to where
-- the restaurant does take orders. The link goes when ordering comes back on: the guest's page
-- would offer it while the restaurant is closed for a while.
create function public.save_ordering(p_restaurant_id uuid, p_takes_orders boolean, p_order_url text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_order_url, '')), '');
  v_before public.restaurants;
  v_after public.restaurants;
begin
  perform private.require_member(p_restaurant_id);
  if p_takes_orders is null then
    raise exception 'p_takes_orders is required' using errcode = '22023';
  end if;
  if v_url is not null and (length(v_url) > 500 or not private.is_https_url(v_url)) then
    raise exception 'The link is a whole https address' using errcode = '22023';
  end if;
  if not p_takes_orders and v_url is null then
    return private.settings_refusal('needs_link');
  end if;

  select * into v_before from public.restaurants r where r.id = p_restaurant_id for update;
  update public.restaurants r
  set
    ordering_mode = case
      when not p_takes_orders then 'loyalty_only'::public.ordering_mode
      when r.ordering_mode = 'loyalty_only' then 'abar_screen'::public.ordering_mode
      else r.ordering_mode
    end,
    external_order_url = case when p_takes_orders then null else v_url end
  where r.id = p_restaurant_id
  returning * into v_after;

  if v_after.ordering_mode <> v_before.ordering_mode then
    perform private.audit(
      p_restaurant_id, 'restaurant.ordering_changed', 'restaurants', p_restaurant_id,
      jsonb_build_object('from', v_before.ordering_mode, 'to', v_after.ordering_mode)
    );
  end if;
  return private.settings_saved(p_restaurant_id);
end;
$$;

comment on function public.save_ordering(uuid, boolean, text) is
  'Whether guests order through Abar, or follow a link to where the restaurant takes orders. For its members.';

-- Closing for a while, and opening again. For managers too: a kitchen that is down does not wait
-- for the owner. Opening for the first time is open_restaurant's, so a draft is refused.
create function public.set_restaurant_paused(p_restaurant_id uuid, p_paused boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.restaurant_status;
  v_next public.restaurant_status;
begin
  perform private.require_member(p_restaurant_id);
  if p_paused is null then
    raise exception 'p_paused is required' using errcode = '22023';
  end if;
  select r.status into v_status from public.restaurants r where r.id = p_restaurant_id for update;
  if v_status = 'draft' then
    return private.settings_refusal('not_open');
  end if;
  v_next := case when p_paused then 'paused' else 'live' end;
  if v_next <> v_status then
    update public.restaurants r set status = v_next where r.id = p_restaurant_id;
    perform private.audit(
      p_restaurant_id, case when p_paused then 'restaurant.paused' else 'restaurant.resumed' end,
      'restaurants', p_restaurant_id
    );
  end if;
  return private.settings_saved(p_restaurant_id);
end;
$$;

comment on function public.set_restaurant_paused(uuid, boolean) is
  'Closes a restaurant for a while (guests see its menu and cannot order), or opens it again. For its members.';

-- Signs a tablet out from afar: one that was lost, sold or given to someone else. A screen that is
-- signed out already is no problem.
create function public.sign_out_screen(p_device_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices;
begin
  select * into v_device
  from public.devices d
  where d.id = p_device_id and private.is_member(d.restaurant_id)
  for update;
  if not found or (select private.is_anonymous_session()) then
    return private.settings_refusal('not_found');
  end if;
  if v_device.revoked_at is null then
    update public.devices d set revoked_at = now() where d.id = v_device.id;
    delete from private.staff_unlocks u where u.device_id = v_device.id;
    perform private.audit(
      v_device.restaurant_id, 'device.signed_out', 'devices', v_device.id,
      jsonb_build_object('label', v_device.label)
    );
  end if;
  return private.settings_saved(v_device.restaurant_id);
end;
$$;

comment on function public.sign_out_screen(uuid) is
  'Signs one of the restaurant''s Orders screens out. For its members.';

-- Deletes a restaurant, for its owner, who types its name. Not while a guest waits for an order.
-- { ok: true }, or { ok: false, error } with owner_only, wrong_name or orders_open.
create function public.delete_restaurant(p_restaurant_id uuid, p_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants;
  v_members jsonb;
begin
  perform private.require_member(p_restaurant_id);
  if not private.is_member(p_restaurant_id, array['owner']::public.member_role[]) then
    return private.settings_refusal('owner_only');
  end if;
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id for update;
  if lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')))
    <> lower(btrim(regexp_replace(v_restaurant.name, '\s+', ' ', 'g')))
  then
    return private.settings_refusal('wrong_name');
  end if;
  if private.has_open_orders(p_restaurant_id) then
    return private.settings_refusal('orders_open');
  end if;

  select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role) order by m.created_at, m.id)
  into v_members
  from public.restaurant_members m
  where m.restaurant_id = p_restaurant_id;
  -- All that bringing it back takes.
  perform private.audit(
    p_restaurant_id, 'restaurant.deleted', 'restaurants', p_restaurant_id,
    jsonb_build_object('status', v_restaurant.status, 'slug', v_restaurant.slug, 'members', v_members)
  );

  update public.restaurants r
  set
    status = 'draft',
    deleted_at = now(),
    -- The same form sent once more makes a new restaurant instead of finding this one.
    create_request_id = null,
    -- The address of a draft nobody saw is free again. One that guests know is never given to
    -- another restaurant.
    slug = case
      when v_restaurant.status = 'draft' and v_restaurant.opened_at is null
        then 'deleted-' || lower(private.random_code(12))
      else r.slug
    end
  where r.id = p_restaurant_id;

  update public.devices d set revoked_at = now()
  where d.restaurant_id = p_restaurant_id and d.revoked_at is null;
  delete from private.staff_unlocks u
  using public.devices d
  where d.id = u.device_id and d.restaurant_id = p_restaurant_id;
  delete from private.device_pairings p where p.restaurant_id = p_restaurant_id;
  -- A menu still being read is not read to its end.
  update public.menu_imports i
  set status = 'failed', error = 'unreadable', lease_until = null, finished_at = now()
  where i.restaurant_id = p_restaurant_id and i.status in ('queued', 'processing');
  delete from public.restaurant_members m where m.restaurant_id = p_restaurant_id;

  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.delete_restaurant(uuid, text) is
  'Deletes a restaurant for its owner: nobody finds or runs it any more. Its records stay.';

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.has_open_orders(uuid) from public, anon, authenticated, service_role;
revoke all on function private.settings_json(uuid) from public, anon, authenticated, service_role;
revoke all on function private.settings_refusal(text) from public, anon, authenticated, service_role;
revoke all on function private.settings_saved(uuid) from public, anon, authenticated, service_role;

revoke all on function public.get_restaurant_settings(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.save_ordering(uuid, boolean, text)
  from public, anon, authenticated, service_role;
revoke all on function public.set_restaurant_paused(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.sign_out_screen(uuid) from public, anon, authenticated, service_role;
revoke all on function public.delete_restaurant(uuid, text)
  from public, anon, authenticated, service_role;

grant execute on function public.get_restaurant_settings(uuid) to authenticated;
grant execute on function public.save_ordering(uuid, boolean, text) to authenticated;
grant execute on function public.set_restaurant_paused(uuid, boolean) to authenticated;
grant execute on function public.sign_out_screen(uuid) to authenticated;
grant execute on function public.delete_restaurant(uuid, text) to authenticated;
