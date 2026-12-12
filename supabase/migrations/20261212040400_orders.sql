-- W1: orders, order history and kitchen printers (build plan sections 7.4 and 11).
--
-- Orders are placed only by the place-order function (phase W6), which prices every line from
-- the database. Clients read orders here; nobody inserts or prices them directly.

-- ---------------------------------------------------------------------------------------------
-- orders
-- ---------------------------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- Null for an anonymous diner until they claim, and after an account is deleted.
  guest_id uuid references public.guests (id) on delete set null,
  -- The auth user who placed it (anonymous or not). Null after the account is deleted.
  user_id uuid references auth.users (id) on delete set null,
  table_id uuid,
  table_label text check (length(table_label) <= 30),
  -- Per restaurant per local day, shown as "#12". Set by trigger.
  daily_number integer not null default 0,
  local_date date not null default '1970-01-01',
  status public.order_status not null default 'new',
  channel public.order_channel not null,
  notes text check (length(notes) <= 500),
  subtotal_cents integer not null check (subtotal_cents between 0 and 100000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  external_ref text check (length(external_ref) <= 200),
  cancel_reason text check (length(cancel_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  unique (user_id, idempotency_key),
  unique (restaurant_id, local_date, daily_number),
  foreign key (table_id, restaurant_id)
    references public.dining_tables (id, restaurant_id) on delete set null (table_id),
  constraint orders_cancel_reason_only_when_cancelled
    check (cancel_reason is null or status = 'cancelled')
);

create index orders_restaurant_active_idx on public.orders (restaurant_id, local_date, status);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_guest_idx on public.orders (guest_id, created_at desc);
create index orders_table_idx on public.orders (table_id);

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function private.set_updated_at();

alter table public.points_ledger
  add constraint points_ledger_order_fk foreign key (order_id) references public.orders (id);
create index points_ledger_order_idx on public.points_ledger (order_id);

-- Daily order numbers. One counter row per restaurant and local day; the upsert takes a row lock,
-- so two orders placed at the same moment never get the same number.
create table private.order_counters (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  local_date date not null,
  last_number integer not null,
  primary key (restaurant_id, local_date)
);

create function private.assign_daily_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
begin
  select r.timezone into strict v_timezone from public.restaurants r where r.id = new.restaurant_id;
  new.local_date := (now() at time zone v_timezone)::date;

  insert into private.order_counters as c (restaurant_id, local_date, last_number)
  values (new.restaurant_id, new.local_date, 1)
  on conflict (restaurant_id, local_date) do update set last_number = c.last_number + 1
  returning last_number into new.daily_number;

  return new;
end;
$$;

create trigger orders_assign_daily_number
  before insert on public.orders
  for each row execute function private.assign_daily_number();

-- The order lifecycle (also OrderStatus rules in packages/shared/src/rules/orders.ts).
create function private.is_valid_order_transition(
  p_from public.order_status,
  p_to public.order_status
)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case p_from
    when 'new' then p_to in ('accepted', 'cancelled')
    when 'accepted' then p_to in ('preparing', 'ready', 'cancelled')
    when 'preparing' then p_to in ('ready', 'cancelled')
    when 'ready' then p_to in ('served', 'cancelled')
    else false
  end
$$;

create function private.check_order_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.restaurant_id <> old.restaurant_id
    or new.daily_number <> old.daily_number
    or new.local_date <> old.local_date
    or new.subtotal_cents <> old.subtotal_cents
    or new.currency <> old.currency
    or new.idempotency_key <> old.idempotency_key
    or new.channel <> old.channel
    or new.created_at <> old.created_at
  then
    raise exception 'An order''s number, restaurant and price never change' using errcode = '42501';
  end if;
  if new.status <> old.status and not private.is_valid_order_transition(old.status, new.status) then
    raise exception 'An order cannot go from % to %', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger orders_check_change
  before update on public.orders
  for each row execute function private.check_order_change();

-- ---------------------------------------------------------------------------------------------
-- order_items and order_events
-- ---------------------------------------------------------------------------------------------

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  restaurant_id uuid not null,
  item_id uuid references public.menu_items (id) on delete set null,
  -- Snapshots keep old orders readable after the menu changes.
  name_snapshot text not null check (length(btrim(name_snapshot)) between 1 and 120),
  variant_snapshot jsonb check (variant_snapshot is null or jsonb_typeof(variant_snapshot) = 'object'),
  modifiers_snapshot jsonb not null default '[]' check (jsonb_typeof(modifiers_snapshot) = 'array'),
  quantity integer not null check (quantity between 1 and 99),
  unit_price_cents integer not null check (unit_price_cents between 0 and 10000000),
  line_total_cents integer not null,
  notes text check (length(notes) <= 200),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete cascade,
  constraint order_items_line_total check (line_total_cents = unit_price_cents * quantity)
);

create index order_items_order_idx on public.order_items (order_id, position);
create index order_items_restaurant_idx on public.order_items (restaurant_id);
create index order_items_item_idx on public.order_items (item_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  order_id uuid not null,
  restaurant_id uuid not null,
  status public.order_status not null,
  -- Actors are kept as plain ids so history survives deleted accounts and devices.
  actor_user_id uuid,
  actor_staff_id uuid,
  actor_device_id uuid,
  note text check (length(note) <= 200),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete cascade
);

create index order_events_order_idx on public.order_events (order_id, seq);
create index order_events_restaurant_idx on public.order_events (restaurant_id, created_at desc);

create trigger order_events_append_only
  before update or delete on public.order_events
  for each row execute function private.prevent_change();

-- Staff and device actors are passed by the functions that act for them (phases W6 and W7)
-- through transaction settings; a signed-in owner is auth.uid().
create function private.setting_uuid(p_name text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_value text := nullif(current_setting(p_name, true), '');
begin
  return v_value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

create function private.record_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status <> old.status then
    insert into public.order_events (
      order_id, restaurant_id, status, actor_user_id, actor_staff_id, actor_device_id, note
    ) values (
      new.id, new.restaurant_id, new.status, (select auth.uid()),
      private.setting_uuid('abar.actor_staff_id'), private.setting_uuid('abar.actor_device_id'),
      case when new.status = 'cancelled' then new.cancel_reason end
    );
  end if;
  return null;
end;
$$;

create trigger orders_record_event
  after insert or update of status on public.orders
  for each row execute function private.record_order_event();

-- ---------------------------------------------------------------------------------------------
-- printers and print_jobs (phase W6b)
-- ---------------------------------------------------------------------------------------------

create table public.printers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  provider public.printer_provider not null,
  label text not null default 'Kitchen' check (length(btrim(label)) between 1 and 60),
  device_mac text check (device_mac ~ '^([0-9a-f]{2}:){5}[0-9a-f]{2}$'),
  serial text check (length(serial) <= 100),
  -- SHA-256 of the printer's poll secret, hex. Never readable by clients.
  poll_secret_hash text check (poll_secret_hash ~ '^[0-9a-f]{64}$'),
  last_poll_at timestamptz,
  status public.printer_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  constraint printers_identified check (device_mac is not null or serial is not null)
);

create index printers_restaurant_idx on public.printers (restaurant_id);

create trigger printers_set_updated_at
  before update on public.printers
  for each row execute function private.set_updated_at();

create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  printer_id uuid not null,
  order_id uuid not null,
  restaurant_id uuid not null,
  status public.print_job_status not null default 'queued',
  attempts integer not null default 0 check (attempts between 0 and 10),
  last_error text check (length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (printer_id, restaurant_id)
    references public.printers (id, restaurant_id) on delete cascade,
  foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete cascade
);

create index print_jobs_queue_idx on public.print_jobs (printer_id, status, created_at);
create index print_jobs_order_idx on public.print_jobs (order_id);
create index print_jobs_restaurant_idx on public.print_jobs (restaurant_id);

create trigger print_jobs_set_updated_at
  before update on public.print_jobs
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.printers enable row level security;
alter table public.print_jobs enable row level security;

-- orders, order_items, order_events: the diner who placed the order and the restaurant's
-- members read them. Placing orders and changing their status are functions (phase W6).
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.order_events to authenticated;

create policy "diners read their own orders"
  on public.orders for select to authenticated
  using (user_id = (select auth.uid()));
create policy "members read their restaurant's orders"
  on public.orders for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "diners read their own order items"
  on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())
  ));
create policy "members read their restaurant's order items"
  on public.order_items for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "diners read their own order history"
  on public.order_events for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())
  ));
create policy "members read their restaurant's order history"
  on public.order_events for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- printers: members see printers and rename them; setup and the poll secret are phase W6b.
grant select (id, restaurant_id, provider, label, device_mac, serial, last_poll_at, status,
  created_at, updated_at) on public.printers to authenticated;
grant update (label) on public.printers to authenticated;

create policy "members read printers"
  on public.printers for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members rename printers"
  on public.printers for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

grant select on public.print_jobs to authenticated;

create policy "members read print jobs"
  on public.print_jobs for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on table private.order_counters from public;
revoke all on function private.assign_daily_number() from public;
revoke all on function private.is_valid_order_transition(public.order_status, public.order_status)
  from public;
revoke all on function private.check_order_change() from public;
revoke all on function private.setting_uuid(text) from public;
revoke all on function private.record_order_event() from public;

grant execute on function private.is_valid_order_transition(public.order_status, public.order_status)
  to authenticated, service_role;
grant execute on function private.setting_uuid(text) to authenticated, service_role;
