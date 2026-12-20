-- Faster reads (W10c): who may read a row is worked out once per query, not once per row.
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
