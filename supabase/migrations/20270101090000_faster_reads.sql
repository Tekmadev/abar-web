-- Faster reads (W10c): who may read a row is worked out once per query, not once per row, and a
-- menu and the Orders screen's board are put together with fewer steps.
--
-- The read policies called private.is_member(restaurant_id) and private.is_guest(guest_id), which
-- Postgres has to run for every row it looks at. A query without a filter of its own, such as a
-- guest counting their rewards, ran one on every reward of every guest. The policies now compare
-- the row with the caller's own guest id and restaurants, which are looked up once and let
-- Postgres use the indexes. Who may read what stays the same: 020_rls_visibility checks every table.
--
-- Where guests and members both read a table, its two policies become one, so a query goes through
-- one check. Writes keep private.is_member: they touch a few rows at a time.

-- ---------------------------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------------------------

create function private.my_guest_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id from public.guests g where g.user_id = (select auth.uid())
$$;

comment on function private.my_guest_id() is
  'The caller''s guest profile, or null. For read policies: guest_id = (select private.my_guest_id()) looks it up once per query.';

create function private.my_restaurant_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.restaurant_id), '{}')
  from public.restaurant_members m
  where m.user_id = (select auth.uid())
    and m.role in ('owner', 'manager')
$$;

comment on function private.my_restaurant_ids() is
  'The restaurants the caller owns or manages, never null. For read policies: restaurant_id = any ((select private.my_restaurant_ids())::uuid[]) looks them up once per query.';

revoke all on function private.my_guest_id() from public;
revoke all on function private.my_restaurant_ids() from public;
-- Policies run as the caller. Neither tells a caller more than their own ids.
grant execute on function private.my_guest_id() to authenticated, service_role;
grant execute on function private.my_restaurant_ids() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Tables guests and members both read: one policy each
-- ---------------------------------------------------------------------------------------------

drop policy "guests read their own bills" on public.bills;
drop policy "members read their restaurant's bills" on public.bills;
create policy "guests and members read bills" on public.bills
  for select to authenticated
  using (
    guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "guests read their own restaurants" on public.guest_restaurants;
drop policy "members read their guests' visits" on public.guest_restaurants;
create policy "guests and members read guest restaurants" on public.guest_restaurants
  for select to authenticated
  using (
    guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "guests read their own points" on public.points_ledger;
drop policy "members read their restaurant's points" on public.points_ledger;
create policy "guests and members read points" on public.points_ledger
  for select to authenticated
  using (
    guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "guests read their own ratings" on public.ratings;
drop policy "members read their restaurant's ratings" on public.ratings;
create policy "guests and members read ratings" on public.ratings
  for select to authenticated
  using (
    guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "guests read their own referrals" on public.referrals;
drop policy "members read their restaurant's referrals" on public.referrals;
create policy "guests and members read referrals" on public.referrals
  for select to authenticated
  using (
    referrer_guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "guests read their own rewards" on public.rewards;
drop policy "members read their restaurant's rewards" on public.rewards;
create policy "guests and members read rewards" on public.rewards
  for select to authenticated
  using (
    guest_id = (select private.my_guest_id())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

-- An order belongs to the account that placed it. The dishes of a group's order are for the whole
-- table, so their account reads them through get_my_order, which hides what is not theirs.
drop policy "diners read their own orders" on public.orders;
drop policy "members read their restaurant's orders" on public.orders;
create policy "diners and members read orders" on public.orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "diners read their own order items" on public.order_items;
drop policy "members read their restaurant's order items" on public.order_items;
create policy "diners and members read order items" on public.order_items
  for select to authenticated
  using (
    order_id = any (array(
      select o.id from public.orders o where o.user_id = (select auth.uid()) and o.group_id is null
    ))
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

drop policy "diners read their own order history" on public.order_events;
drop policy "members read their restaurant's order history" on public.order_events;
create policy "diners and members read order history" on public.order_events
  for select to authenticated
  using (
    order_id = any (array(
      select o.id from public.orders o where o.user_id = (select auth.uid())
    ))
    or restaurant_id = any ((select private.my_restaurant_ids())::uuid[])
  );

-- ---------------------------------------------------------------------------------------------
-- Tables only the guest reads
-- ---------------------------------------------------------------------------------------------

alter policy "guests read their own consents" on public.consents
  using (guest_id = (select private.my_guest_id()));
alter policy "guests read their own legal acceptances" on public.legal_acceptances
  using (guest_id = (select private.my_guest_id()));

-- Only the read policies above used it.
drop function private.is_guest(uuid);

-- ---------------------------------------------------------------------------------------------
-- Tables only members read
-- ---------------------------------------------------------------------------------------------

alter policy "members read their restaurants" on public.restaurants
  using (id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read the member list" on public.restaurant_members
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read staff" on public.staff
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read devices" on public.devices
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read tables" on public.dining_tables
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read QR codes" on public.qr_codes
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read availability windows" on public.availability_windows
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read menu imports" on public.menu_imports
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read menus" on public.menus
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read menu sections" on public.menu_sections
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read menu items" on public.menu_items
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read item variants" on public.item_variants
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read item tags" on public.item_tags
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read modifier groups" on public.modifier_groups
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read modifier options" on public.modifier_options
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read item modifier groups" on public.item_modifier_groups
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read offers" on public.offers
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read redemption attempts" on public.redemption_attempts
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read printers" on public.printers
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read print jobs" on public.print_jobs
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read automations" on public.automations
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read their restaurant's messages" on public.messages
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));
alter policy "members read their restaurant's audit log" on public.audit_log
  using (restaurant_id = any ((select private.my_restaurant_ids())::uuid[]));

-- ---------------------------------------------------------------------------------------------
-- Foreign keys that had no index: without one, deleting the row they point at reads the whole table
-- ---------------------------------------------------------------------------------------------

-- Deleting an account.
create index devices_created_by_idx on public.devices (created_by) where created_by is not null;
create index device_pairings_created_by_idx on private.device_pairings (created_by);
create index item_tags_confirmed_by_idx on public.item_tags (confirmed_by)
  where confirmed_by is not null;
create index menu_imports_created_by_idx on public.menu_imports (created_by)
  where created_by is not null;
create index menus_published_by_idx on public.menus (published_by) where published_by is not null;
create index referrals_referred_idx on public.referrals (referred_guest_id)
  where referred_guest_id is not null;

-- Removing a table's code, a dish, an import, a staff member or an Orders screen.
create index guest_restaurants_source_qr_code_idx on public.guest_restaurants (source_qr_code)
  where source_qr_code is not null;
create index offers_reward_item_idx on public.offers (reward_item_id)
  where reward_item_id is not null;
create index menus_source_import_idx on public.menus (source_import_id)
  where source_import_id is not null;
create index redemption_attempts_reward_idx on public.redemption_attempts (reward_id)
  where reward_id is not null;
create index redemption_attempts_staff_idx on public.redemption_attempts (staff_id)
  where staff_id is not null;
create index rewards_redeemed_by_staff_idx on public.rewards (redeemed_by_staff_id)
  where redeemed_by_staff_id is not null;
create index rewards_redeemed_device_idx on public.rewards (redeemed_device_id)
  where redeemed_device_id is not null;

-- ---------------------------------------------------------------------------------------------
-- A menu and the Orders screen's board: what the load test found the database spends its time on
-- (docs/LOAD_TEST.md). Both give the same answer as before.
-- ---------------------------------------------------------------------------------------------

-- It asked for the sizes, options and tags of every dish in turn. Now each is read once for the
-- whole menu, and then shared out over the dishes.
create or replace function private.menu_sections_json(p_menu_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with dishes as materialized (
    select i.*, live.id is not null as has_live, live.is_available as live_available,
      live.sold_out_until as live_sold_out_until
    from public.menu_sections s
    join public.menu_items i on i.section_id = s.id
    left join public.menu_items live on live.id = i.origin_id
    where s.menu_id = p_menu_id
  ),
  variants as materialized (
    select v.item_id, jsonb_agg(
      jsonb_build_object(
        'id', v.id,
        'name', v.name,
        'price_cents', v.price_cents,
        'is_default', v.is_default
      ) order by v.position, v.name
    ) as list
    from public.item_variants v
    where v.item_id = any (array(select d.id from dishes d))
    group by v.item_id
  ),
  choices as materialized (
    select img.item_id, img.group_id, img.position
    from public.item_modifier_groups img
    where img.item_id = any (array(select d.id from dishes d))
  ),
  -- A group is put together once, however many dishes offer it.
  modifier_groups as materialized (
    select g.id, g.position, g.name, jsonb_build_object(
      'id', g.id,
      'name', g.name,
      'min_select', g.min_select,
      'max_select', g.max_select,
      'free_quantity', g.free_quantity,
      'options', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', mo.id,
            'name', mo.name,
            'price_delta_cents', mo.price_delta_cents,
            'is_default', mo.is_default,
            'is_available', mo.is_available
          ) order by mo.position, mo.name
        )
        from public.modifier_options mo
        where mo.group_id = g.id
      ), '[]'::jsonb)
    ) as json
    from public.modifier_groups g
    where g.id = any (array(select c.group_id from choices c))
  ),
  dish_groups as materialized (
    select c.item_id, jsonb_agg(g.json order by c.position, g.position, g.name) as list
    from choices c
    join modifier_groups g on g.id = c.group_id
    group by c.item_id
  ),
  dish_tags as materialized (
    select it.item_id,
      jsonb_agg(
        jsonb_build_object('code', t.code, 'kind', t.kind, 'status', it.status) order by t.position
      ) filter (where it.confirmed_at is not null) as confirmed,
      bool_or(t.kind = 'allergen' and it.confirmed_at is null) as allergens_unconfirmed
    from public.item_tags it
    join public.tags t on t.code = it.tag_code
    where it.item_id = any (array(select d.id from dishes d))
    group by it.item_id
  ),
  section_dishes as materialized (
    select d.section_id, jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'description', d.description,
        'base_price_cents', d.base_price_cents,
        'photo_path', d.photo_path,
        'is_available', coalesce(d.live_available, d.is_available),
        'sold_out_until', case when d.has_live then d.live_sold_out_until else d.sold_out_until end,
        'badges', to_jsonb(d.badges),
        'extras', d.extras,
        'variants', coalesce(v.list, '[]'::jsonb),
        'modifier_groups', coalesce(g.list, '[]'::jsonb),
        'tags', coalesce(t.confirmed, '[]'::jsonb),
        'allergens_unconfirmed', coalesce(t.allergens_unconfirmed, false)
      ) order by d.position, d.name
    ) as list
    from dishes d
    left join variants v on v.item_id = d.id
    left join dish_groups g on g.item_id = d.id
    left join dish_tags t on t.item_id = d.id
    group by d.section_id
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'description', s.description,
      'availability', case when w.id is not null then jsonb_build_object(
        'name', w.name,
        'days', to_jsonb(w.days),
        'start_time', to_char(w.start_time, 'HH24:MI'),
        'end_time', to_char(w.end_time, 'HH24:MI')
      ) end,
      'items', coalesce(sd.list, '[]'::jsonb)
    ) order by s.position, s.name
  ), '[]'::jsonb)
  from public.menu_sections s
  left join public.availability_windows w on w.id = s.availability_id
  left join section_dishes sd on sd.section_id = s.id
  where s.menu_id = p_menu_id
$$;

-- The orders still being made, without going through every order the restaurant ever had.
create index orders_on_board_idx on public.orders (restaurant_id, created_at)
  where status in ('new', 'accepted', 'preparing', 'ready');

-- Only the two calls to order_json_as() changed. Through order_json(), which does nothing but call
-- it, Postgres planned the query behind it again for every order on the board.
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
      select jsonb_agg(private.order_json_as(o.id, null, true) order by o.created_at, o.id)
      from public.orders o
      where o.restaurant_id = v_restaurant.id
        and o.status in ('new', 'accepted', 'preparing', 'ready')
        and o.created_at > now() - interval '1 day'
    ), '[]'::jsonb),
    'done', coalesce((
      select jsonb_agg(
        private.order_json_as(d.id, null, true) order by d.updated_at desc, d.id
      )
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
