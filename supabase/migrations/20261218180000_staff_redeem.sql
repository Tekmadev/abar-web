-- W7: staff redeem a guest's reward, and owners manage the people who may (build plan section 11).
--
-- Redeeming happens on the restaurant's Orders screen (a device an owner signed in once, W6). A
-- staff member unlocks it with their own PIN (unlock_redeem), then checks a guest's code
-- (check_reward) and redeems it (redeem_reward) until they lock it or leave it alone for five
-- minutes. Everything is decided here: the PIN, the reward's rules and the limits after wrong
-- tries. Every redemption and every refused code or PIN is kept in redemption_attempts.
--
-- A visit is counted once per guest and restaurant a day, when a reward is redeemed or an order is
-- served. Points are for what a guest spends: a served order earns them from its total
-- (restaurants.settings.centsPerPoint). Redeeming a reward earns none.

-- ---------------------------------------------------------------------------------------------
-- Who is at the screen
-- ---------------------------------------------------------------------------------------------

-- The staff member redeeming on a device now. Clients never read this table.
create table private.staff_unlocks (
  device_id uuid primary key references public.devices (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index staff_unlocks_staff_idx on private.staff_unlocks (staff_id);

alter table private.staff_unlocks enable row level security;
revoke all on table private.staff_unlocks from public, anon, authenticated;

-- How long a screen stays unlocked after the last use (STAFF_UNLOCK_MINUTES).
create function private.staff_unlock_time()
returns interval
language sql
immutable
parallel safe
set search_path = ''
as $$ select interval '5 minutes' $$;

-- The staff member a device is unlocked for, if any: still working here, and not idle too long.
create function private.unlocked_staff(p_device_id uuid)
returns public.staff
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from private.staff_unlocks u
  join public.staff s on s.id = u.staff_id
  where u.device_id = p_device_id
    and u.expires_at > now()
    and s.active
    and s.pin_hash is not null
$$;

-- The active staff member of a restaurant with this PIN, if any. Sorting makes Postgres compare
-- every hash, so the answer takes as long for a wrong PIN as for a right one.
create function private.staff_with_pin(p_restaurant_id uuid, p_pin text)
returns public.staff
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.staff s
  where s.restaurant_id = p_restaurant_id
    and s.active
    and s.pin_hash is not null
    and s.pin_hash = extensions.crypt(p_pin, s.pin_hash)
  order by s.created_at, s.id
  limit 1
$$;

-- 4 to 6 digits.
create function private.is_staff_pin(p_pin text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select coalesce(p_pin ~ '^[0-9]{4,6}$', false) $$;

-- The PINs people try first: one digit repeated, or digits counting up or down (isEasyPin in the
-- shared package).
create function private.is_easy_pin(p_pin text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_pin ~ '^([0-9])\1*$'
    or strpos('0123456789', p_pin) > 0
    or strpos('9876543210', p_pin) > 0
$$;

-- Someone who no longer works here keeps their name in the history but loses their PIN, and any
-- screen they had unlocked is locked. A PIN is set again to bring them back.
create function private.staff_lose_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.active then
    new.pin_hash := null;
    delete from private.staff_unlocks where staff_id = new.id;
  end if;
  return new;
end;
$$;

create trigger staff_lose_pin
  before update on public.staff
  for each row when (not new.active)
  execute function private.staff_lose_pin();

-- ---------------------------------------------------------------------------------------------
-- Limits after wrong tries
-- ---------------------------------------------------------------------------------------------

-- When a device may try again, or null while it is under the limit: at most p_tries attempts with
-- this result in any p_window. A right answer in between does not reset it, so knowing one PIN
-- does not help to guess another.
create function private.tries_over_until(
  p_device_id uuid,
  p_result public.redemption_result,
  p_tries int,
  p_window interval
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select a.created_at + p_window
  from public.redemption_attempts a
  where a.device_id = p_device_id
    and a.result = p_result
    and a.created_at > clock_timestamp() - p_window
  order by a.created_at desc
  offset p_tries - 1
  limit 1
$$;

-- Wrong PINs: 5 in 15 minutes (PIN_LIMIT).
create function private.pin_locked_until(p_device_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$ select private.tries_over_until(p_device_id, 'invalid_pin', 5, interval '15 minutes') $$;

-- Unknown codes: 10 in 10 minutes (REWARD_CODE_LIMIT).
create function private.codes_locked_until(p_device_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$ select private.tries_over_until(p_device_id, 'not_found', 10, interval '10 minutes') $$;

-- Keeps an attempt. One made while the screen is over a limit is kept once a minute at most.
create function private.log_redemption(
  p_device public.devices,
  p_staff_id uuid,
  p_code text,
  p_result public.redemption_result,
  p_reward_id uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_result = 'rate_limited' and exists (
    select 1 from public.redemption_attempts a
    where a.device_id = p_device.id
      and a.result = 'rate_limited'
      and a.created_at > clock_timestamp() - interval '1 minute'
  ) then
    return;
  end if;
  insert into public.redemption_attempts (
    restaurant_id, code_tried, result, reward_id, staff_id, device_id
  ) values (
    p_device.restaurant_id, left(coalesce(p_code, ''), 20), p_result, p_reward_id, p_staff_id,
    p_device.id
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Visits and points
-- ---------------------------------------------------------------------------------------------

-- Whether being here now is a new visit after the last one: another day at the restaurant, and
-- at least four hours later, so a dinner that runs past midnight stays one visit.
create function private.is_new_visit(p_last_visit_at timestamptz, p_timezone text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_last_visit_at is null or (
    p_last_visit_at <= now() - interval '4 hours'
    and (p_last_visit_at at time zone p_timezone)::date < (now() at time zone p_timezone)::date
  )
$$;

-- The points a restaurant gives for an amount spent: one for every centsPerPoint (its setting,
-- 0 to 100000, where 0 gives none; else 10, so a dollar is 10 points), whole points only.
create function private.points_for_spend(p_settings jsonb, p_cents int)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_cents is null or p_cents <= 0 or rate.cents = 0 then 0
    -- The most one line of the ledger holds.
    else least(p_cents / rate.cents, 100000)
  end
  from (
    select case
      when jsonb_typeof(p_settings -> 'centsPerPoint') = 'number'
        and (p_settings ->> 'centsPerPoint') ~ '^[0-9]{1,6}$'
        and (p_settings ->> 'centsPerPoint')::int <= 100000
      then (p_settings ->> 'centsPerPoint')::int
      else 10
    end as cents
  ) rate
$$;

-- Counts a visit, once a day. The update takes the row's lock, so an order served and a reward
-- redeemed at the same moment count one visit.
create function private.record_visit(p_guest_id uuid, p_restaurant_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_timezone text;
begin
  select r.timezone into strict v_timezone
  from public.restaurants r
  where r.id = p_restaurant_id;

  insert into public.guest_restaurants (guest_id, restaurant_id)
  values (p_guest_id, p_restaurant_id)
  on conflict (guest_id, restaurant_id) do nothing;

  update public.guest_restaurants gr
  set visit_count = gr.visit_count + 1, last_visit_at = now()
  where gr.guest_id = p_guest_id
    and gr.restaurant_id = p_restaurant_id
    and private.is_new_visit(gr.last_visit_at, v_timezone);
end;
$$;

-- An order earns its points once, whatever happens to it later.
create unique index points_ledger_order_earns_once on public.points_ledger (order_id)
  where reason = 'order';

-- A served order is a visit and earns points, when it belongs to a guest (a diner with an
-- account). Its subtotal is the server's own sum of its lines, before tax and tip.
create function private.count_served_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_points int;
begin
  perform private.record_visit(new.guest_id, new.restaurant_id);
  if not private.has_feature(new.restaurant_id, 'loyalty_points') then
    return null;
  end if;
  select private.points_for_spend(r.settings, new.subtotal_cents) into strict v_points
  from public.restaurants r
  where r.id = new.restaurant_id;
  if v_points > 0 then
    insert into public.points_ledger (guest_id, restaurant_id, delta, reason, order_id, created_by)
    values (new.guest_id, new.restaurant_id, v_points, 'order', new.id, (select auth.uid()))
    on conflict (order_id) where reason = 'order' do nothing;
  end if;
  return null;
end;
$$;

create trigger orders_count_visit
  after update of status on public.orders
  for each row when (new.status = 'served' and old.status <> 'served' and new.guest_id is not null)
  execute function private.count_served_order();

-- ---------------------------------------------------------------------------------------------
-- A reward as staff see it, and whether it can be used now
-- ---------------------------------------------------------------------------------------------

-- Why a reward cannot be redeemed now, or null when it can: checkRedeemable() in
-- packages/shared/src/rules/rewards.ts. Minimum spend and dine-in are for staff to confirm.
create function private.reward_refusal(p_reward public.rewards, p_timezone text)
returns public.redemption_result
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone p_timezone;
  v_day int := extract(dow from v_local)::int;
  v_minutes int := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_days int[];
  v_start int := private.minutes_of_day(p_reward.rules_snapshot #>> '{validTime,start}');
  v_end int := private.minutes_of_day(p_reward.rules_snapshot #>> '{validTime,end}');
begin
  if p_reward.status = 'redeemed' then
    return 'already_redeemed';
  elsif p_reward.status = 'void' then
    return 'void';
  elsif p_reward.status = 'expired' or p_reward.expires_at <= now() then
    return 'expired';
  end if;

  if jsonb_typeof(p_reward.rules_snapshot -> 'validDays') = 'array' then
    select array_agg(d::int) into v_days
    from jsonb_array_elements_text(p_reward.rules_snapshot -> 'validDays') d;
  end if;
  if v_start is null or v_end is null then
    if v_days is not null and not (v_day = any (v_days)) then
      return 'not_valid_now';
    end if;
  elsif not private.in_weekly_window(v_day, v_minutes, v_days, v_start, v_end) then
    return 'not_valid_now';
  end if;
  return null;
end;
$$;

-- StaffReward in the shared package: what staff need to honor a reward, and nothing more about
-- the guest than their first name and visits here.
create function private.staff_reward_json(p_reward public.rewards, p_timezone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_reward.id,
    'code', p_reward.code,
    'title', o.title,
    'description', o.reward_description,
    'rules', jsonb_build_object(
      'minSpendCents', p_reward.rules_snapshot -> 'minSpendCents',
      'dineInOnly', coalesce(p_reward.rules_snapshot -> 'dineInOnly', 'false'::jsonb),
      'validDays', p_reward.rules_snapshot -> 'validDays',
      'validTime', p_reward.rules_snapshot -> 'validTime'
    ),
    'expires_at', p_reward.expires_at,
    'redeemed_at', p_reward.redeemed_at,
    'redeemed_by', s.display_name,
    'guest', jsonb_build_object(
      'first_name', g.first_name,
      'joined_at', coalesce(gr.first_seen_at, p_reward.issued_at),
      'visit_number', greatest(
        coalesce(gr.visit_count, 0)
          + case when private.is_new_visit(gr.last_visit_at, p_timezone) then 1 else 0 end,
        1
      )
    )
  )
  from public.offers o
  join public.guests g on g.id = p_reward.guest_id
  left join public.guest_restaurants gr
    on gr.guest_id = p_reward.guest_id and gr.restaurant_id = p_reward.restaurant_id
  left join public.staff s on s.id = p_reward.redeemed_by_staff_id
  where o.id = p_reward.offer_id
$$;

-- The last things that happened with codes: a redeemed reward, or a known one refused. Wrong PINs
-- and unknown codes come only with p_everything.
create function private.redemption_activity(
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
      'guest_first_name', g.first_name
    ) order by a.created_at desc, a.id
  ), '[]'::jsonb)
  from (
    select *
    from public.redemption_attempts ra
    where ra.restaurant_id = p_restaurant_id
      and ra.created_at >= p_since
      and (p_everything or ra.reward_id is not null)
    order by ra.created_at desc, ra.id
    limit p_limit
  ) a
  left join public.staff s on s.id = a.staff_id
  left join public.devices d on d.id = a.device_id
  left join public.rewards rw on rw.id = a.reward_id
  left join public.offers o on o.id = rw.offer_id
  left join public.guests g on g.id = rw.guest_id
$$;

-- Today's activity at a restaurant (its local day), for the redeem screen: the last five.
create function private.todays_redemptions(p_restaurant public.restaurants)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.redemption_activity(
    p_restaurant.id,
    date_trunc('day', now() at time zone p_restaurant.timezone) at time zone p_restaurant.timezone,
    5,
    false
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Redeeming, on an Orders screen
-- ---------------------------------------------------------------------------------------------

-- What the redeem screen starts with, or null when the caller is not an active Orders screen.
-- staff is who it is unlocked for, null while locked; today's activity names guests, so it comes
-- only unlocked. staff_ready is false until someone here has a PIN.
create function public.get_redeem_screen()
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
    'today', case when v_staff.id is not null
      then private.todays_redemptions(v_restaurant) else '[]'::jsonb end,
    'server_time', now()
  );
end;
$$;

-- A staff member's PIN: { ok: true, staff, today } unlocks the screen for them. { ok: false, error }
-- is 'signed_out' (not an Orders screen any more), 'no_staff' (nobody here has a PIN yet),
-- 'invalid_pin' with tries_left, or 'rate_limited' with retry_at after too many wrong PINs.
create function public.unlock_redeem(p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_tries constant int := 5;
  v_device public.devices := private.current_device();
  v_restaurant public.restaurants;
  v_staff public.staff;
  v_retry_at timestamptz;
  v_wrong int;
begin
  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'signed_out');
  end if;
  -- One try at a time per screen, so many at once cannot get past the limit.
  perform pg_advisory_xact_lock(hashtextextended('redeem:' || v_device.id, 0));

  if not exists (
    select 1 from public.staff s
    where s.restaurant_id = v_device.restaurant_id and s.active and s.pin_hash is not null
  ) then
    return jsonb_build_object('ok', false, 'error', 'no_staff');
  end if;

  v_retry_at := private.pin_locked_until(v_device.id);
  if v_retry_at is not null then
    perform private.log_redemption(v_device, null, null, 'rate_limited');
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_at', v_retry_at);
  end if;

  if private.is_staff_pin(p_pin) then
    v_staff := private.staff_with_pin(v_device.restaurant_id, p_pin);
  end if;
  if v_staff.id is null then
    -- The PIN that was tried is never kept.
    perform private.log_redemption(v_device, null, null, 'invalid_pin');
    v_retry_at := private.pin_locked_until(v_device.id);
    if v_retry_at is not null then
      return jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_at', v_retry_at);
    end if;
    select count(*) into v_wrong
    from public.redemption_attempts a
    where a.device_id = v_device.id
      and a.result = 'invalid_pin'
      and a.created_at > clock_timestamp() - interval '15 minutes';
    return jsonb_build_object(
      'ok', false, 'error', 'invalid_pin', 'tries_left', c_tries - v_wrong
    );
  end if;

  insert into private.staff_unlocks (device_id, staff_id, expires_at)
  values (v_device.id, v_staff.id, now() + private.staff_unlock_time())
  on conflict (device_id) do update
    set staff_id = excluded.staff_id, unlocked_at = now(), expires_at = excluded.expires_at;
  update public.staff set last_used_at = now() where id = v_staff.id;

  select * into strict v_restaurant from public.restaurants r where r.id = v_device.restaurant_id;
  return jsonb_build_object(
    'ok', true,
    'staff', jsonb_build_object('id', v_staff.id, 'name', v_staff.display_name),
    'today', private.todays_redemptions(v_restaurant)
  );
end;
$$;

-- "Lock", and leaving the redeem screen. Whether it was unlocked.
create function public.lock_redeem()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.current_device();
begin
  delete from private.staff_unlocks where device_id = v_device.id;
  return found;
end;
$$;

-- The reward a code stands for at a restaurant: its active one, else the last that had it.
-- p_lock holds its row until the transaction ends, so a code is redeemed once.
create function private.reward_by_code(p_restaurant_id uuid, p_code text, p_lock boolean)
returns public.rewards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reward public.rewards;
begin
  if p_lock then
    select * into v_reward
    from public.rewards r
    where r.restaurant_id = p_restaurant_id and r.code = p_code
    order by (r.status = 'active') desc, r.issued_at desc
    limit 1
    for update;
  else
    select * into v_reward
    from public.rewards r
    where r.restaurant_id = p_restaurant_id and r.code = p_code
    order by (r.status = 'active') desc, r.issued_at desc
    limit 1;
  end if;
  return v_reward;
end;
$$;

-- The shared first half of check_reward() and redeem_reward(): is this an unlocked screen under
-- its limits, and is there a usable reward behind the code? `refused` is the answer to give when
-- not; every refused code is kept.
create function private.open_reward(
  p_code text,
  p_lock boolean,
  out device public.devices,
  out staff public.staff,
  out restaurant public.restaurants,
  out reward public.rewards,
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
  v_reason public.redemption_result;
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
  reward := private.reward_by_code(restaurant.id, v_code, p_lock);
  if reward.id is null then
    -- Another restaurant's code is unknown here too.
    perform private.log_redemption(device, staff.id, v_code, 'not_found');
    refused := jsonb_build_object('ok', false, 'error', 'not_found');
    return;
  end if;

  v_reason := private.reward_refusal(reward, restaurant.timezone);
  if v_reason is not null then
    perform private.log_redemption(device, staff.id, v_code, v_reason, reward.id);
    refused := jsonb_build_object(
      'ok', false, 'error', v_reason,
      'reward', private.staff_reward_json(reward, restaurant.timezone)
    );
  end if;
end;
$$;

-- Looks a guest's code up without using it: { ok: true, reward } when it can be redeemed now, else
-- { ok: false, error }: 'signed_out' (not an Orders screen any more), 'locked' (a PIN is needed),
-- 'rate_limited' with retry_at, 'not_found' (no such code at this restaurant), or 'expired',
-- 'already_redeemed', 'void' or 'not_valid_now' with the reward.
create function public.check_reward(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_found record;
begin
  select * into v_found from private.open_reward(p_code, false);
  if v_found.refused is not null then
    return v_found.refused;
  end if;
  return jsonb_build_object(
    'ok', true, 'reward', private.staff_reward_json(v_found.reward, (v_found.restaurant).timezone)
  );
end;
$$;

-- Redeems a guest's code, once: { ok: true, reward }, or { ok: false, error } as check_reward(),
-- and 'confirm_min_spend' when the reward needs a minimum spend that the caller has not said staff
-- checked on the bill (Abar does not see bills).
create function public.redeem_reward(p_code text, p_min_spend_confirmed boolean default false)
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
  v_reward public.rewards;
begin
  select * into v_found from private.open_reward(p_code, true);
  if v_found.refused is not null then
    return v_found.refused;
  end if;
  v_device := v_found.device;
  v_staff := v_found.staff;
  v_reward := v_found.reward;

  if jsonb_typeof(v_reward.rules_snapshot -> 'minSpendCents') = 'number'
    and (v_reward.rules_snapshot ->> 'minSpendCents')::numeric > 0
    and p_min_spend_confirmed is not true
  then
    return jsonb_build_object(
      'ok', false, 'error', 'confirm_min_spend',
      'reward', private.staff_reward_json(v_reward, (v_found.restaurant).timezone)
    );
  end if;

  update public.rewards r
  set status = 'redeemed', redeemed_at = now(), redeemed_by_staff_id = v_staff.id,
    redeemed_device_id = v_device.id
  where r.id = v_reward.id
  returning * into v_reward;

  perform private.log_redemption(v_device, v_staff.id, v_reward.code, 'redeemed', v_reward.id);
  perform private.record_visit(v_reward.guest_id, v_reward.restaurant_id);
  update public.staff set last_used_at = now() where id = v_staff.id;

  return jsonb_build_object(
    'ok', true,
    'reward', private.staff_reward_json(v_reward, (v_found.restaurant).timezone)
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The people who may redeem (owners and managers)
-- ---------------------------------------------------------------------------------------------

-- The caller must run the restaurant, with an account of their own.
create function private.require_member(p_restaurant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
    or private.is_anonymous_session()
    or not private.is_member(p_restaurant_id)
  then
    raise exception 'Only the restaurant''s owner or a manager can do this' using errcode = '42501';
  end if;
end;
$$;

-- StaffMember in the shared package. Whether there is a PIN, never the PIN or its hash.
create function private.staff_json(p_staff public.staff)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_staff.id,
    'name', p_staff.display_name,
    'active', p_staff.active,
    'has_pin', p_staff.pin_hash is not null,
    'last_used_at', p_staff.last_used_at,
    'redeemed_30_days', (
      select count(*) from public.rewards r
      where r.restaurant_id = p_staff.restaurant_id
        and r.redeemed_by_staff_id = p_staff.id
        and r.redeemed_at > now() - interval '30 days'
    )
  )
$$;

-- The staff page: everyone who works or worked here, and the last 50 things that happened with
-- codes and PINs in 30 days.
create function public.get_staff(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return jsonb_build_object(
    'timezone', (select r.timezone from public.restaurants r where r.id = p_restaurant_id),
    'staff', coalesce((
      select jsonb_agg(private.staff_json(s) order by s.active desc, s.display_name, s.created_at, s.id)
      from public.staff s
      where s.restaurant_id = p_restaurant_id
    ), '[]'::jsonb),
    'activity', private.redemption_activity(
      p_restaurant_id, now() - interval '30 days', 50, true
    ),
    'server_time', now()
  );
end;
$$;

-- Whether a PIN can be given to someone at a restaurant: 'invalid_pin' (not 4 to 6 digits),
-- 'easy_pin', 'pin_taken' (a colleague has it, and a PIN says who is at the screen), or null.
create function private.pin_problem(p_restaurant_id uuid, p_staff_id uuid, p_pin text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_holder public.staff;
begin
  if not private.is_staff_pin(p_pin) then
    return 'invalid_pin';
  elsif private.is_easy_pin(p_pin) then
    return 'easy_pin';
  end if;
  v_holder := private.staff_with_pin(p_restaurant_id, p_pin);
  if v_holder.id is not null and v_holder.id is distinct from p_staff_id then
    return 'pin_taken';
  end if;
  return null;
end;
$$;

-- Adds someone with their PIN: { ok: true, staff } or { ok: false, error }: 'invalid_name' (1 to 60
-- characters), 'too_many' (50 people with a PIN), or a PIN problem (above).
create function public.add_staff(p_restaurant_id uuid, p_name text, p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_problem text;
  v_staff public.staff;
begin
  perform private.require_member(p_restaurant_id);
  if length(v_name) not between 1 and 60 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;
  -- One change of PINs at a time per restaurant, so two people never get the same one.
  perform pg_advisory_xact_lock(hashtextextended('staff_pins:' || p_restaurant_id, 0));
  if (
    select count(*) from public.staff s
    where s.restaurant_id = p_restaurant_id and s.active
  ) >= 50 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  v_problem := private.pin_problem(p_restaurant_id, null, p_pin);
  if v_problem is not null then
    return jsonb_build_object('ok', false, 'error', v_problem);
  end if;

  insert into public.staff (restaurant_id, display_name, pin_hash)
  values (p_restaurant_id, v_name, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  returning * into v_staff;
  perform private.audit(p_restaurant_id, 'staff.added', 'staff', v_staff.id);
  return jsonb_build_object('ok', true, 'staff', private.staff_json(v_staff));
end;
$$;

-- The restaurant a staff member belongs to, when the caller runs it; null otherwise.
create function private.managed_staff(p_staff_id uuid)
returns public.staff
language sql
volatile
security definer
set search_path = ''
as $$
  select s.*
  from public.staff s
  where s.id = p_staff_id
    and not private.is_anonymous_session()
    and private.is_member(s.restaurant_id)
$$;

-- A new PIN, which also brings back someone who was removed: { ok: true, staff } or
-- { ok: false, error }: 'not_found', 'too_many' or a PIN problem. A screen unlocked with the old
-- PIN is locked.
create function public.set_staff_pin(p_staff_id uuid, p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_staff public.staff := private.managed_staff(p_staff_id);
  v_problem text;
begin
  if v_staff.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_pins:' || v_staff.restaurant_id, 0));
  if not v_staff.active and (
    select count(*) from public.staff s
    where s.restaurant_id = v_staff.restaurant_id and s.active
  ) >= 50 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  v_problem := private.pin_problem(v_staff.restaurant_id, v_staff.id, p_pin);
  if v_problem is not null then
    return jsonb_build_object('ok', false, 'error', v_problem);
  end if;

  update public.staff s
  set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), active = true
  where s.id = v_staff.id
  returning * into v_staff;
  delete from private.staff_unlocks where staff_id = v_staff.id;
  perform private.audit(v_staff.restaurant_id, 'staff.pin_set', 'staff', v_staff.id);
  return jsonb_build_object('ok', true, 'staff', private.staff_json(v_staff));
end;
$$;

-- Someone who no longer works here: their PIN stops at once, their history stays. { ok: true,
-- staff } or { ok: false, error: 'not_found' }.
create function public.remove_staff(p_staff_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_staff public.staff := private.managed_staff(p_staff_id);
begin
  if v_staff.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_staff.active then
    update public.staff s set active = false where s.id = v_staff.id returning * into v_staff;
    perform private.audit(v_staff.restaurant_id, 'staff.removed', 'staff', v_staff.id);
  end if;
  return jsonb_build_object('ok', true, 'staff', private.staff_json(v_staff));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Realtime: a diner's reward screen hears when staff redeem it
-- ---------------------------------------------------------------------------------------------

-- { operation: 'UPDATE', record: { id, restaurant_id, status, redeemed_at } } on the private topic
-- reward:<reward id>.
create function private.broadcast_reward_change()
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
        'id', new.id,
        'restaurant_id', new.restaurant_id,
        'status', new.status,
        'redeemed_at', new.redeemed_at
      )
    ),
    tg_op, 'reward:' || new.id, true
  );
  return null;
end;
$$;

create trigger rewards_broadcast
  after update of status on public.rewards
  for each row when (new.status <> old.status)
  execute function private.broadcast_reward_change();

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

comment on column public.redemption_attempts.code_tried is
  'The reward code as it was tried. Empty for a wrong PIN, which is never kept.';
comment on function public.get_redeem_screen() is
  'The redeem screen of the calling Orders screen: its restaurant, who it is unlocked for, whether anyone has a PIN, and today''s redemptions while unlocked. Null for anyone else.';
comment on function public.unlock_redeem(text) is
  'Unlocks the calling Orders screen for the staff member with this PIN, for five minutes after each use. At most 5 wrong PINs in 15 minutes.';
comment on function public.lock_redeem() is
  'Locks the calling Orders screen''s redeem page. Whether it was unlocked.';
comment on function public.check_reward(text) is
  'Looks up a guest''s reward code at the unlocked Orders screen''s restaurant without redeeming it. Refused codes are kept in redemption_attempts; at most 10 unknown codes in 10 minutes.';
comment on function public.redeem_reward(text, boolean) is
  'Redeems a guest''s reward code once, as the staff member the Orders screen is unlocked for, and counts the visit.';
comment on function public.get_staff(uuid) is
  'A restaurant''s staff and their last redemptions, for its owner and managers.';
comment on function public.add_staff(uuid, text, text) is
  'Adds a staff member with a PIN of 4 to 6 digits. Owners and managers only.';
comment on function public.set_staff_pin(uuid, text) is
  'Gives a staff member a new PIN, and brings them back when they were removed. Owners and managers only.';
comment on function public.remove_staff(uuid) is
  'Stops a staff member''s PIN and keeps their history. Owners and managers only.';

revoke all on function private.staff_unlock_time() from public, anon, authenticated, service_role;
revoke all on function private.unlocked_staff(uuid) from public, anon, authenticated, service_role;
revoke all on function private.staff_with_pin(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.is_staff_pin(text) from public, anon, authenticated, service_role;
revoke all on function private.is_easy_pin(text) from public, anon, authenticated, service_role;
revoke all on function private.staff_lose_pin() from public, anon, authenticated, service_role;
revoke all on function private.tries_over_until(uuid, public.redemption_result, int, interval)
  from public, anon, authenticated, service_role;
revoke all on function private.pin_locked_until(uuid) from public, anon, authenticated, service_role;
revoke all on function private.codes_locked_until(uuid) from public, anon, authenticated, service_role;
revoke all on function private.log_redemption(public.devices, uuid, text, public.redemption_result, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.is_new_visit(timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function private.points_for_spend(jsonb, int)
  from public, anon, authenticated, service_role;
revoke all on function private.record_visit(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.count_served_order() from public, anon, authenticated, service_role;
revoke all on function private.reward_refusal(public.rewards, text)
  from public, anon, authenticated, service_role;
revoke all on function private.staff_reward_json(public.rewards, text)
  from public, anon, authenticated, service_role;
revoke all on function private.redemption_activity(uuid, timestamptz, int, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.todays_redemptions(public.restaurants)
  from public, anon, authenticated, service_role;
revoke all on function private.reward_by_code(uuid, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.open_reward(text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.require_member(uuid) from public, anon, authenticated, service_role;
revoke all on function private.staff_json(public.staff) from public, anon, authenticated, service_role;
revoke all on function private.pin_problem(uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function private.managed_staff(uuid) from public, anon, authenticated, service_role;
revoke all on function private.broadcast_reward_change() from public, anon, authenticated, service_role;

revoke all on function public.get_redeem_screen() from public, anon, authenticated, service_role;
revoke all on function public.unlock_redeem(text) from public, anon, authenticated, service_role;
revoke all on function public.lock_redeem() from public, anon, authenticated, service_role;
revoke all on function public.check_reward(text) from public, anon, authenticated, service_role;
revoke all on function public.redeem_reward(text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.get_staff(uuid) from public, anon, authenticated, service_role;
revoke all on function public.add_staff(uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.set_staff_pin(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.remove_staff(uuid) from public, anon, authenticated, service_role;

grant execute on function public.get_redeem_screen() to authenticated;
grant execute on function public.unlock_redeem(text) to authenticated;
grant execute on function public.lock_redeem() to authenticated;
grant execute on function public.check_reward(text) to authenticated;
grant execute on function public.redeem_reward(text, boolean) to authenticated;
grant execute on function public.get_staff(uuid) to authenticated;
grant execute on function public.add_staff(uuid, text, text) to authenticated;
grant execute on function public.set_staff_pin(uuid, text) to authenticated;
grant execute on function public.remove_staff(uuid) to authenticated;
