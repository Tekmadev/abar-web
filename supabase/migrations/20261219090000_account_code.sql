-- The guest's account code (W7, second part): a guest without an Abar order shows the QR code of
-- their account, a cashier scans it on the redeem screen, types the bill and the guest earns points
-- for it. Points follow spending (docs/OPEN_QUESTIONS.md, 5); what the guest ordered through Abar
-- on the same visit earned its points when it was served, so it comes off the bill.

-- ---------------------------------------------------------------------------------------------
-- The account code
-- ---------------------------------------------------------------------------------------------

-- One code per guest, for every restaurant. It only lets staff give points, never take them. Guests
-- read their own through get_my_account_code(); no client reads this table.
create table private.account_codes (
  guest_id uuid primary key references public.guests (id) on delete cascade,
  code text not null unique default private.random_code(8)
    check (code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$'),
  created_at timestamptz not null default now()
);

alter table private.account_codes enable row level security;
revoke all on table private.account_codes from public, anon, authenticated;

-- The caller's account code, made the first time they ask. Null without a guest profile.
create function public.get_my_account_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
  v_code text;
begin
  select g.id into v_guest_id from public.guests g where g.user_id = (select auth.uid());
  if v_guest_id is null then
    return null;
  end if;
  -- Thirty characters in eight places: a code that is taken is rare, and then another is drawn.
  loop
    select a.code into v_code from private.account_codes a where a.guest_id = v_guest_id;
    exit when v_code is not null;
    insert into private.account_codes (guest_id) values (v_guest_id) on conflict do nothing;
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Bills
-- ---------------------------------------------------------------------------------------------

-- A bill a guest earned points for at the counter, as staff typed it: before tax and tip. Kept with
-- who typed it, so an owner can see every point given by hand.
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete set null,
  staff_id uuid,
  device_id uuid,
  -- Made by the screen for each bill, so sending it twice gives points once.
  request_id uuid not null,
  amount_cents integer not null check (amount_cents between 1 and 500000),
  -- The part ordered through Abar, which earned its points when it was served.
  order_cents integer not null default 0 check (order_cents >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by_staff_id uuid,
  unique (restaurant_id, request_id),
  foreign key (staff_id, restaurant_id)
    references public.staff (id, restaurant_id) on delete set null (staff_id),
  foreign key (undone_by_staff_id, restaurant_id)
    references public.staff (id, restaurant_id) on delete set null (undone_by_staff_id),
  foreign key (device_id, restaurant_id)
    references public.devices (id, restaurant_id) on delete set null (device_id)
);

create index bills_restaurant_idx on public.bills (restaurant_id, created_at desc);
create index bills_guest_idx on public.bills (guest_id, restaurant_id, created_at desc);
create index bills_staff_idx on public.bills (staff_id);
create index bills_undone_by_staff_idx on public.bills (undone_by_staff_id);
create index bills_device_idx on public.bills (device_id);

-- The Abar orders a bill covers, so the next bill does not take them off again.
create table private.bill_orders (
  order_id uuid primary key references public.orders (id) on delete cascade,
  bill_id uuid not null references public.bills (id) on delete cascade
);

create index bill_orders_bill_idx on private.bill_orders (bill_id);

alter table public.bills enable row level security;
alter table private.bill_orders enable row level security;
revoke all on table private.bill_orders from public, anon, authenticated;

-- The guest and the restaurant's members read bills; only the functions below write.
grant select on public.bills to authenticated;

create policy "guests read their own bills"
  on public.bills for select to authenticated
  using ((select private.is_guest(guest_id)));
create policy "members read their restaurant's bills"
  on public.bills for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- A bill gives its points once, and takes them back once.
alter type public.points_reason add value 'bill';
alter table public.points_ledger add column bill_id uuid references public.bills (id);
create unique index points_ledger_bill_once on public.points_ledger (bill_id, sign(delta))
  where bill_id is not null;

-- ---------------------------------------------------------------------------------------------
-- What an amount earns
-- ---------------------------------------------------------------------------------------------

-- What a point costs at a restaurant (its centsPerPoint setting, 0 to 100000, where 0 gives no
-- points; else 10, so a dollar is 10 points).
create function private.cents_per_point(p_settings jsonb)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_settings -> 'centsPerPoint') = 'number'
      and (p_settings ->> 'centsPerPoint') ~ '^[0-9]{1,6}$'
      and (p_settings ->> 'centsPerPoint')::int <= 100000
    then (p_settings ->> 'centsPerPoint')::int
    else 10
  end
$$;

create or replace function private.points_for_spend(p_settings jsonb, p_cents int)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_cents is null or p_cents <= 0 or private.cents_per_point(p_settings) = 0 then 0
    -- The most one line of the ledger holds.
    else least(p_cents / private.cents_per_point(p_settings), 100000)
  end
$$;

-- A guest's Abar orders that belong on a bill typed now: from this visit (the four hours that also
-- tell one visit from the next), not cancelled, and not on an earlier bill.
create function private.orders_for_bill(p_guest_id uuid, p_restaurant_id uuid)
returns setof public.orders
language sql
stable
security definer
set search_path = ''
as $$
  select o.*
  from public.orders o
  where o.guest_id = p_guest_id
    and o.restaurant_id = p_restaurant_id
    and o.status <> 'cancelled'
    and o.created_at > now() - interval '4 hours'
    and not exists (select 1 from private.bill_orders b where b.order_id = o.id)
$$;

-- ---------------------------------------------------------------------------------------------
-- Giving points for a bill, on an unlocked Orders screen
-- ---------------------------------------------------------------------------------------------

-- The shared first half of find_guest() and add_bill(), as open_reward() is for rewards: is this an
-- unlocked screen under its limits, and whose code is it? Unknown codes count toward the same limit
-- as unknown reward codes.
create function private.open_guest(
  p_code text,
  out device public.devices,
  out staff public.staff,
  out restaurant public.restaurants,
  out guest public.guests,
  out refused jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_retry_at timestamptz;
begin
  device := private.current_device();
  if device.id is null then
    refused := jsonb_build_object('ok', false, 'error', 'signed_out');
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('redeem:' || device.id, 0));

  staff := private.unlocked_staff(device.id);
  if staff.id is null then
    refused := jsonb_build_object('ok', false, 'error', 'locked');
    return;
  end if;
  update private.staff_unlocks
  set expires_at = now() + private.staff_unlock_time()
  where device_id = device.id;

  v_retry_at := private.codes_locked_until(device.id);
  if v_retry_at is not null then
    perform private.log_redemption(device, staff.id, v_code, 'rate_limited');
    refused := jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_at', v_retry_at);
    return;
  end if;

  select * into strict restaurant from public.restaurants r where r.id = device.restaurant_id;
  select g.* into guest
  from private.account_codes a
  join public.guests g on g.id = a.guest_id
  where a.code = v_code;
  if guest.id is null then
    perform private.log_redemption(device, staff.id, v_code, 'not_found');
    refused := jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
end;
$$;

-- The last bill of a guest's visit here, or null: { at, amount_cents, points, staff_name }.
create function private.recent_bill_json(p_guest_id uuid, p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'at', b.created_at, 'amount_cents', b.amount_cents, 'points', b.points,
    'staff_name', s.display_name
  )
  from public.bills b
  left join public.staff s on s.id = b.staff_id
  where b.guest_id = p_guest_id
    and b.restaurant_id = p_restaurant_id
    and b.undone_at is null
    and b.created_at > now() - interval '4 hours'
  order by b.created_at desc, b.id
  limit 1
$$;

-- How long staff can take a bill back (BILL_UNDO_MINUTES).
create function private.bill_undo_time()
returns interval
language sql
immutable
parallel safe
set search_path = ''
as $$ select interval '10 minutes' $$;

-- BillReceipt in the shared package: what a bill gave, and the guest's balance now.
create function private.bill_json(p_bill public.bills)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_bill.id,
    'guest_first_name', g.first_name,
    'amount_cents', p_bill.amount_cents,
    'order_cents', p_bill.order_cents,
    'currency', p_bill.currency,
    'points', p_bill.points,
    'points_balance', coalesce(gr.points_balance, 0),
    'undo_until', p_bill.created_at + private.bill_undo_time(),
    'undone', p_bill.undone_at is not null
  )
  from (select 1) one
  left join public.guests g on g.id = p_bill.guest_id
  left join public.guest_restaurants gr
    on gr.guest_id = p_bill.guest_id and gr.restaurant_id = p_bill.restaurant_id
$$;

-- Whose account code this is, before their bill is typed: { ok: true, guest, order_cents,
-- recent_bill }. order_cents is what comes off the bill; recent_bill is one already typed on this
-- visit. Else { ok: false, error }: 'signed_out', 'locked', 'rate_limited' with retry_at, or
-- 'not_found'. Looking changes nothing for the guest.
create function public.find_guest(p_code text)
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
      select coalesce(sum(o.subtotal_cents), 0)
      from private.orders_for_bill(v_guest.id, v_restaurant.id) o
    ),
    'recent_bill', private.recent_bill_json(v_guest.id, v_restaurant.id)
  );
end;
$$;

-- Gives a guest the points for a bill, before tax and tip, less what they ordered through Abar on
-- this visit: { ok: true, bill }. The same p_request_id again gives the same answer and no more
-- points. Else { ok: false, error } as find_guest(), and 'invalid_amount', 'no_points' (the
-- restaurant gives none, or nothing is left to give them for), or 'confirm_again' with recent_bill
-- when this visit has a bill already and the caller has not said this is another one.
create function public.add_bill(
  p_code text,
  p_amount_cents int,
  p_request_id uuid,
  p_again boolean default false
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
  v_order_ids uuid[];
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

  select coalesce(array_agg(o.id), '{}'), coalesce(sum(o.subtotal_cents), 0)
  into v_order_ids, v_order_cents
  from private.orders_for_bill(v_guest.id, v_restaurant.id) o;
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
  insert into private.bill_orders (order_id, bill_id) select unnest(v_order_ids), v_bill.id;
  insert into public.points_ledger (guest_id, restaurant_id, delta, reason, bill_id, created_by)
  values (v_guest.id, v_restaurant.id, v_points, 'bill', v_bill.id, (select auth.uid()));
  perform private.record_visit(v_guest.id, v_restaurant.id);
  update public.staff set last_used_at = now() where id = v_staff.id;

  return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
end;
$$;

-- Takes a bill's points back within ten minutes, for a wrong amount or a wrong guest: { ok: true,
-- bill }, also when it was taken back before. Else { ok: false, error }: 'signed_out', 'locked',
-- 'not_found' (no such bill at this restaurant), 'too_late', or 'spent' (the guest has used them).
create function public.undo_bill(p_bill_id uuid)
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
  update public.bills
  set undone_at = now(), undone_by_staff_id = v_staff.id
  where id = v_bill.id
  returning * into v_bill;
  return jsonb_build_object('ok', true, 'bill', private.bill_json(v_bill));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What staff and owners see
-- ---------------------------------------------------------------------------------------------

create or replace function public.get_redeem_screen()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
  v_restaurant public.restaurants;
  v_staff public.staff;
begin
  if v_device.id is null then
    return null;
  end if;
  select * into strict v_restaurant from public.restaurants r where r.id = v_device.restaurant_id;
  v_staff := private.unlocked_staff(v_device.id);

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
    'staff', case when v_staff.id is not null then
      jsonb_build_object('id', v_staff.id, 'name', v_staff.display_name)
    end,
    'staff_ready', exists (
      select 1 from public.staff s
      where s.restaurant_id = v_restaurant.id and s.active and s.pin_hash is not null
    ),
    'locked_until', private.pin_locked_until(v_device.id),
    -- What a point costs here, or null when this restaurant gives none.
    'cents_per_point', nullif(private.cents_per_point(v_restaurant.settings), 0),
    'today', case when v_staff.id is not null
      then private.todays_redemptions(v_restaurant) else '[]'::jsonb end,
    'server_time', now()
  );
end;
$$;

-- The last things that happened at the counter: codes as before, and bills as 'points', or
-- 'points_undone' once taken back.
create or replace function private.redemption_activity(
  p_restaurant_id uuid,
  p_since timestamptz,
  p_limit int,
  p_everything boolean
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'at', a.created_at,
      'result', a.result,
      'code', nullif(a.code_tried, ''),
      'staff_name', s.display_name,
      'screen', d.label,
      'reward', o.reward_description,
      'guest_first_name', g.first_name,
      'points', a.points,
      'amount_cents', a.amount_cents,
      'currency', a.currency
    ) order by a.created_at desc, a.id
  ), '[]'::jsonb)
  from (
    select *
    from (
      (
        select ra.id, ra.created_at, ra.result::text as result, ra.code_tried, ra.staff_id,
          ra.device_id, ra.reward_id, null::uuid as guest_id, null::int as points,
          null::int as amount_cents, null::text as currency
        from public.redemption_attempts ra
        where ra.restaurant_id = p_restaurant_id
          and ra.created_at >= p_since
          and (p_everything or ra.reward_id is not null)
        order by ra.created_at desc, ra.id
        limit p_limit
      )
      union all
      (
        select b.id, b.created_at,
          case when b.undone_at is null then 'points' else 'points_undone' end, null, b.staff_id,
          b.device_id, null, b.guest_id, b.points, b.amount_cents, b.currency
        from public.bills b
        where b.restaurant_id = p_restaurant_id
          and b.created_at >= p_since
        order by b.created_at desc, b.id
        limit p_limit
      )
    ) both_kinds
    order by both_kinds.created_at desc, both_kinds.id
    limit p_limit
  ) a
  left join public.staff s on s.id = a.staff_id
  left join public.devices d on d.id = a.device_id
  left join public.rewards rw on rw.id = a.reward_id
  left join public.offers o on o.id = rw.offer_id
  left join public.guests g on g.id = coalesce(rw.guest_id, a.guest_id)
$$;

-- ---------------------------------------------------------------------------------------------
-- Realtime: a guest's phone hears when their points change
-- ---------------------------------------------------------------------------------------------

-- { operation: 'INSERT', record: { restaurant_id, delta, reason, points_balance } } on the private
-- topic points:<guest id>. Triggers run by name, so points_ledger_apply has the new balance ready.
create function private.broadcast_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object(
      'operation', tg_op,
      'record', jsonb_build_object(
        'restaurant_id', new.restaurant_id,
        'delta', new.delta,
        'reason', new.reason,
        'points_balance', (
          select gr.points_balance from public.guest_restaurants gr
          where gr.guest_id = new.guest_id and gr.restaurant_id = new.restaurant_id
        )
      )
    ),
    tg_op, 'points:' || new.guest_id, true
  );
  return null;
end;
$$;

create trigger points_ledger_broadcast
  after insert on public.points_ledger
  for each row execute function private.broadcast_points();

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
-- Comments and function privileges
-- ---------------------------------------------------------------------------------------------

comment on table public.bills is
  'Bills that earned a guest points at the counter, typed by staff after scanning the guest''s account code.';
comment on function public.get_my_account_code() is
  'The signed-in guest''s account code, shown as a QR code for staff to scan. Null without a profile.';
comment on function public.find_guest(text) is
  'On an unlocked Orders screen: whose account code this is, and what comes off their bill.';
comment on function public.add_bill(text, int, uuid, boolean) is
  'On an unlocked Orders screen: gives a guest the points for a bill, once per request.';
comment on function public.undo_bill(uuid) is
  'On an unlocked Orders screen: takes a bill''s points back within ten minutes.';

revoke all on function private.cents_per_point(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.orders_for_bill(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.open_guest(text) from public, anon, authenticated, service_role;
revoke all on function private.recent_bill_json(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.bill_undo_time() from public, anon, authenticated, service_role;
revoke all on function private.bill_json(public.bills)
  from public, anon, authenticated, service_role;
revoke all on function private.broadcast_points() from public, anon, authenticated, service_role;
revoke all on function public.get_my_account_code() from public, anon, authenticated, service_role;
revoke all on function public.find_guest(text) from public, anon, authenticated, service_role;
revoke all on function public.add_bill(text, int, uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.undo_bill(uuid) from public, anon, authenticated, service_role;

grant execute on function public.get_my_account_code() to authenticated;
grant execute on function public.find_guest(text) to authenticated;
grant execute on function public.add_bill(text, int, uuid, boolean) to authenticated;
grant execute on function public.undo_bill(uuid) to authenticated;
