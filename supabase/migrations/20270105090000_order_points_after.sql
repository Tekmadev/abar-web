-- Points for an order placed before signing up (Shajeed, 2026-12-22; docs/OPEN_QUESTIONS.md, Q82).
-- Until now an order placed without an account gave nobody points, and nothing was given after the
-- fact. Now the page of such an order offers its points, and signing up there gives them. See
-- docs/DATA_MODEL.md, "What a first order gives".
--
-- * An order becomes a guest's when they claim it (claim_order_perks, in the next migration), or when
--   they sign in and it moves to an account that knows the restaurant (redeem_merge_ticket, as before).
--   Both set orders.guest_id, and a trigger does the rest: one place, so neither can forget it.
-- * No meal counts twice, whichever comes first. A bill typed after that takes the order off, as it
--   does for every order of the guest's (private.orders_for_bill). A bill typed before that has
--   given points for the order already: private.billed_before remembers how much of it, and the
--   order gives points only for the rest.
-- * Taking such a bill back gives the order the points it was missing.

-- ---------------------------------------------------------------------------------------------
-- What an earlier bill gave points for
-- ---------------------------------------------------------------------------------------------

-- An order that became a guest's after a bill of the same visit was typed for them: the part of it
-- that bill gave points for. (private.bill_orders is the other way round: orders a bill took off.)
create table private.billed_before (
  order_id uuid not null references public.orders (id) on delete cascade,
  bill_id uuid not null references public.bills (id) on delete cascade,
  cents integer not null check (cents > 0),
  primary key (order_id, bill_id)
);

create index billed_before_bill_idx on private.billed_before (bill_id);

alter table private.billed_before enable row level security;
revoke all on table private.billed_before from public, anon, authenticated;

create function private.cents_billed_before(p_order_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(b.cents), 0)::int from private.billed_before b where b.order_id = p_order_id
$$;

-- As in 20261223090000_group_orders, and an order takes off only what no earlier bill counted.
create or replace function private.orders_for_bill(
  p_guest_id uuid, p_restaurant_id uuid, p_table boolean
)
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
    select o.id, o.guest_id, o.subtotal_cents - private.cents_billed_before(o.id) as cents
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
  where h.cents > 0
    and not exists (
      select 1 from private.bill_orders b where b.order_id = h.id and b.guest_id = h.guest_id
    )
$$;

-- ---------------------------------------------------------------------------------------------
-- Giving an order's points
-- ---------------------------------------------------------------------------------------------

-- Brings a guest's points for an order up to what p_cents of it earn: the whole of them the first
-- time (reason 'order'), and later only what is missing ('adjustment'). Never takes any back.
create function private.give_order_points(
  p_order_id uuid, p_restaurant_id uuid, p_guest_id uuid, p_cents int
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_due int;
  v_given int;
begin
  if not private.has_feature(p_restaurant_id, 'loyalty_points') then
    return;
  end if;
  select private.points_for_spend(r.settings, p_cents) into strict v_due
  from public.restaurants r
  where r.id = p_restaurant_id;
  select coalesce(sum(l.delta), 0) into v_given
  from public.points_ledger l
  where l.order_id = p_order_id and l.guest_id = p_guest_id;
  if v_due > v_given then
    insert into public.points_ledger (guest_id, restaurant_id, delta, reason, order_id, created_by)
    values (
      p_guest_id, p_restaurant_id, v_due - v_given,
      case when v_given = 0 then 'order' else 'adjustment' end::public.points_reason,
      p_order_id, (select auth.uid())
    )
    on conflict (order_id, guest_id) where reason = 'order' do nothing;
  end if;
end;
$$;

-- As in 20261223090000_group_orders, less what an earlier bill counted.
create or replace function private.count_served_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_earner record;
begin
  for v_earner in
    select new.guest_id, new.subtotal_cents - private.cents_billed_before(new.id) as cents
    where new.group_id is null and new.guest_id is not null
    union all
    select p.guest_id, p.cents
    from private.group_round_parts(new.id) p
    where new.group_id is not null and p.guest_id is not null
    order by 1
  loop
    perform private.record_visit(v_earner.guest_id, new.restaurant_id);
    perform private.give_order_points(
      new.id, new.restaurant_id, v_earner.guest_id, v_earner.cents
    );
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- An order becomes a guest's
-- ---------------------------------------------------------------------------------------------

-- How long after it was placed an order still gives its points to whoever placed it. Long enough
-- for the evening, short enough that the visit it counts is today's.
create function private.order_claim_time()
returns interval
language sql
immutable
parallel safe
set search_path = ''
as $$ select interval '12 hours' $$;

-- Sets apart what the guest's bills of this visit gave points for already, then counts the visit and
-- gives the points if the order was served before. One that is not served yet gives them then.
create function private.order_got_guest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left int := new.subtotal_cents;
  v_part int;
  v_bill record;
begin
  -- The lock add_bill() takes: a bill typed at this moment is either seen here or sees this order.
  perform pg_advisory_xact_lock(
    hashtextextended('bill:' || new.restaurant_id || new.guest_id, 0)
  );
  for v_bill in
    select b.id, b.amount_cents - b.order_cents - (
      select coalesce(sum(p.cents), 0)
      from private.billed_before p
      join public.orders o on o.id = p.order_id
      where p.bill_id = b.id and o.status <> 'cancelled'
    ) as cents
    from public.bills b
    where b.guest_id = new.guest_id
      and b.restaurant_id = new.restaurant_id
      and b.undone_at is null
      -- The same visit, as for a bill typed after an order.
      and b.created_at >= new.created_at
      and b.created_at < new.created_at + interval '4 hours'
    order by b.created_at, b.id
    for update of b
  loop
    v_part := least(v_left, v_bill.cents);
    continue when v_part <= 0;
    insert into private.billed_before (order_id, bill_id, cents)
    values (new.id, v_bill.id, v_part);
    v_left := v_left - v_part;
  end loop;

  if new.status = 'served' and new.created_at > now() - private.order_claim_time() then
    perform private.record_visit(new.guest_id, new.restaurant_id);
    perform private.give_order_points(new.id, new.restaurant_id, new.guest_id, v_left);
  end if;
  return null;
end;
$$;

create trigger orders_got_guest
  after update of guest_id on public.orders
  for each row when (
    old.guest_id is null and new.guest_id is not null
    and new.group_id is null and new.status <> 'cancelled'
  )
  execute function private.order_got_guest();

-- ---------------------------------------------------------------------------------------------
-- What the order's page says about its points
-- ---------------------------------------------------------------------------------------------

-- The points of an order as its guest reads about them (OrderPerks in the shared package), or null
-- when there is nothing to say. p_guest_id is the caller's guest profile, null without one.
create function private.order_points_json(p_order public.orders, p_guest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
  v_billed int;
  v_points int;
  v_state text;
  v_balance int;
begin
  -- Everyone in a group has an account, so a round gives its points by itself.
  if p_order.id is null or p_order.group_id is not null or p_order.status = 'cancelled'
    or not private.has_feature(p_order.restaurant_id, 'loyalty_points')
  then
    return null;
  end if;
  select r.settings into strict v_settings
  from public.restaurants r
  where r.id = p_order.restaurant_id;

  if p_order.guest_id is null then
    if p_order.created_at <= now() - private.order_claim_time() then
      return null;
    end if;
    v_state := 'offered';
    v_points := private.points_for_spend(v_settings, p_order.subtotal_cents);
  elsif p_order.guest_id is distinct from p_guest_id then
    return null;
  else
    select sum(l.delta) into v_points
    from public.points_ledger l
    where l.order_id = p_order.id and l.guest_id = p_guest_id;
    v_billed := private.cents_billed_before(p_order.id);
    if v_points > 0 then
      v_state := 'given';
    elsif p_order.status <> 'served'
      and private.points_for_spend(v_settings, p_order.subtotal_cents - v_billed) > 0
    then
      v_state := 'coming';
      v_points := private.points_for_spend(v_settings, p_order.subtotal_cents - v_billed);
    elsif v_billed > 0 then
      v_state := 'billed';
    end if;
  end if;
  if v_state is null or (v_state <> 'billed' and coalesce(v_points, 0) = 0) then
    return null;
  end if;

  select gr.points_balance into v_balance
  from public.guest_restaurants gr
  where gr.guest_id = p_guest_id and gr.restaurant_id = p_order.restaurant_id;
  return jsonb_build_object(
    'state', v_state,
    'points', coalesce(v_points, 0),
    'points_balance', coalesce(v_balance, 0),
    -- What points are good for here: the reward that costs the least.
    'reward', (
      select jsonb_build_object('title', o.title, 'points_price', o.points_price)
      from public.offers o
      where o.restaurant_id = p_order.restaurant_id and private.is_points_reward_open(o)
      order by o.points_price, o.created_at, o.id
      limit 1
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Taking a bill back
-- ---------------------------------------------------------------------------------------------

-- As in 20261219090000_account_code, and an order the bill had counted gives its own points then.
create or replace function public.undo_bill(p_bill_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
  v_staff public.staff;
  v_bill public.bills;
  v_balance int;
  v_guest_id uuid;
  v_order_ids uuid[];
  v_order record;
begin
  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'signed_out');
  end if;
  v_staff := private.unlocked_staff(v_device.id);
  if v_staff.id is null then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  update private.staff_unlocks
  set expires_at = now() + private.staff_unlock_time()
  where device_id = v_device.id;

  -- The orders it counted, locked before anything else of the guest's: one that staff are serving
  -- at this moment then gives its points either there or here, never in neither.
  select b.guest_id into v_guest_id
  from public.bills b
  where b.id = p_bill_id and b.restaurant_id = v_device.restaurant_id;
  if v_guest_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('bill:' || v_device.restaurant_id || v_guest_id, 0)
    );
    perform 1
    from public.orders o
    where o.id in (select b.order_id from private.billed_before b where b.bill_id = p_bill_id)
    order by o.id
    for no key update;
  end if;

  select * into v_bill
  from public.bills b
  where b.id = p_bill_id and b.restaurant_id = v_device.restaurant_id
  for update;
  if v_bill.id is null or v_bill.guest_id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_bill.undone_at is not null then
    return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
  end if;
  if v_bill.created_at + private.bill_undo_time() < now() then
    return jsonb_build_object('ok', false, 'error', 'too_late');
  end if;
  select gr.points_balance into v_balance
  from public.guest_restaurants gr
  where gr.guest_id = v_bill.guest_id and gr.restaurant_id = v_bill.restaurant_id
  for update;
  if v_balance < v_bill.points then
    return jsonb_build_object('ok', false, 'error', 'spent');
  end if;

  insert into public.points_ledger (guest_id, restaurant_id, delta, reason, bill_id, created_by)
  values (
    v_bill.guest_id, v_bill.restaurant_id, -v_bill.points, 'bill', v_bill.id, (select auth.uid())
  );
  delete from private.bill_orders where bill_id = v_bill.id;

  select array_agg(b.order_id) into v_order_ids
  from private.billed_before b
  where b.bill_id = v_bill.id;
  delete from private.billed_before where bill_id = v_bill.id;
  -- An order that is not served yet gives its points when it is.
  for v_order in
    select o.id, o.restaurant_id, o.guest_id, o.subtotal_cents
    from public.orders o
    where o.id = any (v_order_ids) and o.status = 'served' and o.guest_id is not null
    order by o.id
  loop
    perform private.give_order_points(
      v_order.id, v_order.restaurant_id, v_order.guest_id,
      v_order.subtotal_cents - private.cents_billed_before(v_order.id)
    );
  end loop;
  update public.bills
  set undone_at = now(), undone_by_staff_id = v_staff.id
  where id = v_bill.id
  returning * into v_bill;
  return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.cents_billed_before(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.give_order_points(uuid, uuid, uuid, int)
  from public, anon, authenticated, service_role;
revoke all on function private.order_claim_time()
  from public, anon, authenticated, service_role;
revoke all on function private.order_got_guest()
  from public, anon, authenticated, service_role;
revoke all on function private.order_points_json(public.orders, uuid)
  from public, anon, authenticated, service_role;
