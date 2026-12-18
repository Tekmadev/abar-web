-- W8a: telling a guest's phone how their order is going (docs/DATA_MODEL.md, "Order alerts").
--
-- The web server sends the notifications, right after an Orders screen moves an order
-- (apps/web/lib/push). The database decides whom to tell and that it happens once, and keeps
-- Expo's ticket numbers until their receipts have been read, to stop sending to a phone that no
-- longer has the app.

-- One row per order and step a notification was begun for.
create table private.order_alerts (
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null check (status in ('accepted', 'ready', 'cancelled')),
  begun_at timestamptz not null default now(),
  primary key (order_id, status)
);

-- Notifications Expo took, until their receipts have been read (a day or so). For every kind of
-- notification, not only orders.
create table private.push_tickets (
  ticket_id text primary key check (length(ticket_id) between 1 and 100),
  push_token_id uuid not null references public.push_tokens (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index push_tickets_sent_idx on private.push_tickets (sent_at);
create index push_tickets_token_idx on private.push_tickets (push_token_id);

alter table private.order_alerts enable row level security;
alter table private.push_tickets enable row level security;
revoke all on table private.order_alerts from public, anon, authenticated, service_role;
revoke all on table private.push_tickets from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- begin_order_alert
-- ---------------------------------------------------------------------------------------------

-- What to send for an order that has just moved to p_status, or null when there is nothing to
-- send: not a step guests are told about, the order is not at it (any more), nobody's phone to
-- tell, or somebody else already began it. Answers once per order and step.
create function public.begin_order_alert(p_order_id uuid, p_status public.order_status)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_max_phones constant int := 10;
  v_order public.orders;
  v_phones jsonb;
begin
  if p_status is null or p_status not in ('accepted', 'ready', 'cancelled') then
    return null;
  end if;
  select * into v_order from public.orders o where o.id = p_order_id and o.status = p_status;
  if not found or v_order.user_id is null then
    return null;
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'token', p.expo_push_token,
      'platform', p.platform,
      'app_version', p.app_version
    ) order by p.last_seen_at desc, p.id
  )
  into v_phones
  from (
    select t.id, t.expo_push_token, t.platform, t.app_version, t.last_seen_at
    from public.push_tokens t
    where t.user_id = v_order.user_id and t.disabled_at is null
    order by t.last_seen_at desc, t.id
    limit c_max_phones
  ) p;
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

comment on function public.begin_order_alert(uuid, public.order_status) is
  'Service role only. The phones to tell that an order is accepted, ready or cancelled, with what to say; null when there is nothing to send. Answers once per order and step, so a guest is never told twice.';

-- ---------------------------------------------------------------------------------------------
-- record_push_tickets
-- ---------------------------------------------------------------------------------------------

-- What Expo said at once: p_tickets is [{ "ticket_id", "push_token_id" }] for the notifications it
-- took, p_unregistered the phones it refused because the app is gone.
create function public.record_push_tickets(
  p_tickets jsonb,
  p_unregistered uuid[] default '{}'
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into private.push_tickets (ticket_id, push_token_id)
  select s.ticket_id, t.id
  from jsonb_to_recordset(coalesce(p_tickets, '[]'::jsonb)) as s (ticket_id text, push_token_id uuid)
  -- The phone may have gone meanwhile, with its account.
  join public.push_tokens t on t.id = s.push_token_id
  on conflict do nothing;

  update public.push_tokens t
  set disabled_at = now()
  where t.id = any (p_unregistered) and t.disabled_at is null;
end;
$$;

comment on function public.record_push_tickets(jsonb, uuid[]) is
  'Service role only. Keeps the ticket numbers of notifications Expo took, to read their receipts later, and disables the phones Expo said no longer have the app.';

-- ---------------------------------------------------------------------------------------------
-- get_due_push_tickets and finish_push_tickets
-- ---------------------------------------------------------------------------------------------

-- Expo has receipts after about 15 minutes and keeps them for a day.
create function public.get_due_push_tickets()
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from private.push_tickets k where k.sent_at < now() - interval '25 hours';
  return coalesce((
    select array_agg(d.ticket_id order by d.sent_at, d.ticket_id)
    from (
      select k.ticket_id, k.sent_at
      from private.push_tickets k
      where k.sent_at <= now() - interval '15 minutes'
      order by k.sent_at, k.ticket_id
      limit 1000
    ) d
  ), '{}');
end;
$$;

comment on function public.get_due_push_tickets() is
  'Service role only. Up to 1,000 ticket numbers whose receipts Expo should have by now (15 minutes after sending), oldest first. Forgets the ones Expo no longer keeps.';

-- p_checked are the tickets whose receipts were read; p_unregistered the ones among them whose
-- phone no longer has the app.
create function public.finish_push_tickets(p_checked text[], p_unregistered text[] default '{}')
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.push_tokens t
  set disabled_at = now()
  from private.push_tickets k
  where k.ticket_id = any (p_unregistered)
    and t.id = k.push_token_id
    and t.disabled_at is null
    -- The app was opened on this phone since, so the receipt is out of date.
    and t.last_seen_at <= k.sent_at;

  delete from private.push_tickets k
  where k.ticket_id = any (p_checked) or k.ticket_id = any (p_unregistered);
end;
$$;

comment on function public.finish_push_tickets(text[], text[]) is
  'Service role only. Forgets tickets whose receipts were read, and disables the phones that no longer have the app, unless they registered again after the notification was sent.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function public.begin_order_alert(uuid, public.order_status)
  from public, anon, authenticated, service_role;
revoke all on function public.record_push_tickets(jsonb, uuid[])
  from public, anon, authenticated, service_role;
revoke all on function public.get_due_push_tickets() from public, anon, authenticated, service_role;
revoke all on function public.finish_push_tickets(text[], text[])
  from public, anon, authenticated, service_role;

grant execute on function public.begin_order_alert(uuid, public.order_status) to service_role;
grant execute on function public.record_push_tickets(jsonb, uuid[]) to service_role;
grant execute on function public.get_due_push_tickets() to service_role;
grant execute on function public.finish_push_tickets(text[], text[]) to service_role;
