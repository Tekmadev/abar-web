-- The dashboard's home (W9): how a restaurant is doing, in numbers, over the last 7, 30 or 90 days.
--
-- * Scans and visits were only ever added up, never by day. They are counted by day from here on
--   (private.scan_days, private.visit_days); the totals stay as they were.
-- * A day is the restaurant's own, in its time zone.
-- * get_restaurant_numbers(restaurant, days) answers with the numbers of those days, of as many days
--   before them, and with what the page needs to say what to do next. It names no guest.

-- ---------------------------------------------------------------------------------------------
-- By day
-- ---------------------------------------------------------------------------------------------

create table private.scan_days (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  day date not null,
  scans integer not null check (scans > 0),
  primary key (restaurant_id, day)
);

comment on table private.scan_days is
  'How often a restaurant''s QR codes were scanned, by its own day. Written by resolve_qr_code.';

create table private.visit_days (
  restaurant_id uuid not null,
  guest_id uuid not null,
  day date not null,
  -- They had been here before.
  returning_guest boolean not null,
  primary key (restaurant_id, day, guest_id),
  foreign key (guest_id, restaurant_id)
    references public.guest_restaurants (guest_id, restaurant_id) on delete cascade
);

create index visit_days_guest_idx on private.visit_days (guest_id, restaurant_id);

comment on table private.visit_days is
  'The visits that guest_restaurants.visit_count adds up, by the restaurant''s own day. Written by private.record_visit.';

alter table private.scan_days enable row level security;
alter table private.visit_days enable row level security;
revoke all on table private.scan_days, private.visit_days from public, anon, authenticated, service_role;

-- Of the visits so far only the last one of each guest has a day.
insert into private.visit_days (restaurant_id, guest_id, day, returning_guest)
select
  gr.restaurant_id, gr.guest_id, (gr.last_visit_at at time zone r.timezone)::date, gr.visit_count > 1
from public.guest_restaurants gr
join public.restaurants r on r.id = gr.restaurant_id
where gr.last_visit_at is not null and gr.visit_count > 0;

-- As before, and the visit gets its day.
create or replace function private.record_visit(p_guest_id uuid, p_restaurant_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_visits integer;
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
    and private.is_new_visit(gr.last_visit_at, v_timezone)
  returning gr.visit_count into v_visits;

  if v_visits is not null then
    insert into private.visit_days (restaurant_id, guest_id, day, returning_guest)
    values (p_restaurant_id, p_guest_id, (now() at time zone v_timezone)::date, v_visits > 1)
    on conflict (restaurant_id, day, guest_id) do nothing;
  end if;
end;
$$;

-- As before, and the scan counts for its day. Only a restaurant guests can see is counted by day:
-- an owner trying a code before opening is no guest.
create or replace function public.resolve_qr_code(p_code text)
returns table (
  restaurant_slug text,
  restaurant_name text,
  table_id uuid,
  table_label text,
  kind public.qr_kind
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := private.normalize_qr_code(p_code);
  v_id uuid;
begin
  if v_code is null then
    return;
  end if;

  select q.id into v_id
  from public.qr_codes q
  join public.restaurants r on r.id = q.restaurant_id
  left join public.dining_tables t
    on t.id = q.table_id and t.restaurant_id = q.restaurant_id
  where q.code = v_code
    and private.is_visible_restaurant(r.id, r.status)
    and (q.table_id is null or t.active);

  if v_id is null then
    return;
  end if;

  update public.qr_codes q set scan_count = q.scan_count + 1 where q.id = v_id;

  insert into private.scan_days as d (restaurant_id, day, scans)
  select r.id, (now() at time zone r.timezone)::date, 1
  from public.qr_codes q
  join public.restaurants r on r.id = q.restaurant_id
  where q.id = v_id and r.status <> 'draft'
  on conflict (restaurant_id, day) do update set scans = d.scans + 1;

  return query
  select r.slug, r.name, t.id, t.label, q.kind
  from public.qr_codes q
  join public.restaurants r on r.id = q.restaurant_id
  left join public.dining_tables t
    on t.id = q.table_id and t.restaurant_id = q.restaurant_id
  where q.id = v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The numbers
-- ---------------------------------------------------------------------------------------------

create index guest_restaurants_first_seen_idx
  on public.guest_restaurants (restaurant_id, first_seen_at);
create index rewards_issued_idx on public.rewards (restaurant_id, issued_at);
create index rewards_redeemed_idx on public.rewards (restaurant_id, redeemed_at)
  where redeemed_at is not null;

-- From the first day to the last, both included, in the restaurant's time zone.
create function private.restaurant_numbers(p_restaurant_id uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with r as (
    select
      id,
      p_from::timestamp at time zone timezone as starts,
      (p_to + 1)::timestamp at time zone timezone as ends
    from public.restaurants
    where id = p_restaurant_id
  )
  select jsonb_build_object(
    'scans', (
      select coalesce(sum(d.scans), 0)
      from private.scan_days d
      where d.restaurant_id = r.id and d.day between p_from and p_to
    ),
    'new_guests', (
      select count(*)
      from public.guest_restaurants gr
      where gr.restaurant_id = r.id and gr.first_seen_at >= r.starts and gr.first_seen_at < r.ends
    ),
    -- Guests who were here, and how many of them not for the first time.
    'visitors', (
      select count(distinct v.guest_id)
      from private.visit_days v
      where v.restaurant_id = r.id and v.day between p_from and p_to
    ),
    'returning', (
      select count(distinct v.guest_id)
      from private.visit_days v
      where v.restaurant_id = r.id and v.day between p_from and p_to and v.returning_guest
    ),
    'rewards_claimed', (
      select count(*)
      from public.rewards w
      where w.restaurant_id = r.id and w.status <> 'void'
        and w.issued_at >= r.starts and w.issued_at < r.ends
    ),
    'rewards_redeemed', (
      select count(*)
      from public.rewards w
      where w.restaurant_id = r.id and w.status = 'redeemed'
        and w.redeemed_at >= r.starts and w.redeemed_at < r.ends
    ),
    'orders', (
      select count(*)
      from public.orders o
      where o.restaurant_id = r.id and o.status <> 'cancelled'
        and o.local_date between p_from and p_to
    ),
    'order_cents', (
      select coalesce(sum(o.subtotal_cents), 0)
      from public.orders o
      where o.restaurant_id = r.id and o.status <> 'cancelled'
        and o.local_date between p_from and p_to
    ),
    'ratings', (
      select count(*)
      from public.ratings g
      where g.restaurant_id = r.id and g.created_at >= r.starts and g.created_at < r.ends
    ),
    'stars', (
      select round(avg(g.stars), 1)
      from public.ratings g
      where g.restaurant_id = r.id and g.created_at >= r.starts and g.created_at < r.ends
    )
  )
  from r
$$;

create function public.get_restaurant_numbers(p_restaurant_id uuid, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants;
  v_today date;
begin
  perform private.require_member(p_restaurant_id);
  if p_days is null or p_days not in (7, 30, 90) then
    raise exception 'The numbers are for 7, 30 or 90 days' using errcode = '22023';
  end if;
  select * into strict v_restaurant from public.restaurants r where r.id = p_restaurant_id;
  v_today := (now() at time zone v_restaurant.timezone)::date;
  return jsonb_build_object(
    'days', p_days,
    'currency', v_restaurant.currency,
    'status', v_restaurant.status,
    -- The day guests could first see it, or null. Days before it have no numbers to compare with.
    'opened_on', (v_restaurant.opened_at at time zone v_restaurant.timezone)::date,
    'from', v_today - (p_days - 1),
    'to', v_today,
    'now', private.restaurant_numbers(p_restaurant_id, v_today - (p_days - 1), v_today),
    'before', private.restaurant_numbers(
      p_restaurant_id, v_today - (2 * p_days - 1), v_today - p_days
    ),
    'next', jsonb_build_object(
      'codes', exists (
        select 1
        from public.qr_codes q
        left join public.dining_tables t on t.id = q.table_id
        where q.restaurant_id = p_restaurant_id and (q.table_id is null or t.active)
      ),
      'scanned', exists (
        select 1 from public.qr_codes q where q.restaurant_id = p_restaurant_id and q.scan_count > 0
      ),
      'gift', exists (
        select 1 from public.offers o
        where o.restaurant_id = p_restaurant_id and o.kind = 'welcome' and o.active
      ),
      'rewards', exists (
        select 1 from public.offers o
        where o.restaurant_id = p_restaurant_id and o.points_price is not null and o.active
      ),
      'staff', exists (
        select 1 from public.staff s where s.restaurant_id = p_restaurant_id and s.active
      ),
      -- Rewards guests have now and did not use yet.
      'waiting', (
        select count(*) from public.rewards w
        where w.restaurant_id = p_restaurant_id and w.status = 'active' and w.expires_at > now()
      )
    )
  );
end;
$$;

comment on function public.get_restaurant_numbers(uuid, integer) is
  'How a restaurant did in the last 7, 30 or 90 days and in as many days before, and what is still missing. For its owner and managers.';

revoke all on function private.restaurant_numbers(uuid, date, date)
  from public, anon, authenticated, service_role;
revoke all on function public.get_restaurant_numbers(uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.get_restaurant_numbers(uuid, integer) to authenticated;
