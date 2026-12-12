-- W1: restaurants and the people who run them (build plan section 7.1).

-- ---------------------------------------------------------------------------------------------
-- Validation helpers
-- ---------------------------------------------------------------------------------------------

create function private.is_valid_timezone(p_name text)
returns boolean
language sql
stable
parallel safe
set search_path = ''
as $$
  select p_name is not null and exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_name
  )
$$;

create function private.is_e164(p_phone text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select p_phone ~ '^\+[1-9][0-9]{7,14}$' $$;

create function private.is_https_url(p_url text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select p_url ~ '^https://[^\s/$.?#][^\s]*$' and length(p_url) <= 2048 $$;

-- Restaurant slugs in URLs: lowercase words joined by single hyphens (apps/web/lib/slug.ts).
create function private.is_valid_slug(p_slug text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select length(p_slug) between 2 and 60 and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' $$;

-- ---------------------------------------------------------------------------------------------
-- restaurants
-- ---------------------------------------------------------------------------------------------

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (private.is_valid_slug(slug)),
  name text not null check (length(btrim(name)) between 1 and 120),
  status public.restaurant_status not null default 'draft',
  timezone text not null default 'America/Toronto' check (private.is_valid_timezone(timezone)),
  address_line1 text check (length(address_line1) <= 200),
  address_line2 text check (length(address_line2) <= 200),
  city text check (length(city) <= 100),
  region text check (length(region) <= 100),
  postal_code text check (length(postal_code) <= 20),
  country text not null default 'CA' check (country ~ '^[A-Z]{2}$'),
  phone text check (private.is_e164(phone)),
  cuisine text check (length(cuisine) <= 60),
  logo_path text check (length(logo_path) <= 500),
  -- Validated by RestaurantTheme in packages/shared/src/schemas. Null until the owner picks a
  -- theme; the Abar default theme applies until then.
  theme jsonb check (jsonb_typeof(theme) = 'object'),
  -- Weekly opening hours, validated by OpeningHours in packages/shared/src/schemas.
  hours jsonb not null default '[]' check (jsonb_typeof(hours) = 'array'),
  ordering_mode public.ordering_mode not null default 'abar_screen',
  external_order_url text check (private.is_https_url(external_order_url)),
  pos_provider public.pos_provider not null default 'none',
  google_review_url text check (private.is_https_url(google_review_url)),
  currency text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  -- Quiet hours, default expiry days and similar. Validated by RestaurantSettings.
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurants_loyalty_only_needs_order_url
    check (ordering_mode <> 'loyalty_only' or external_order_url is not null)
);

comment on table public.restaurants is
  'One row per restaurant. Diners see live and paused restaurants only, through get_restaurant_profile().';

create index restaurants_status_idx on public.restaurants (status);

create trigger restaurants_set_updated_at
  before update on public.restaurants
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- restaurant_members
-- ---------------------------------------------------------------------------------------------

create table public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);

create index restaurant_members_user_idx on public.restaurant_members (user_id);

create trigger restaurant_members_set_updated_at
  before update on public.restaurant_members
  for each row execute function private.set_updated_at();

-- Whether the signed-in user belongs to the restaurant with one of the given roles.
-- Security definer so policies on restaurant_members itself do not recurse.
create function private.is_member(
  p_restaurant_id uuid,
  p_roles public.member_role[] default array['owner', 'manager']::public.member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.restaurant_members m
    where m.restaurant_id = p_restaurant_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  )
$$;

-- A restaurant always keeps at least one owner.
create function private.keep_one_owner()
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
    and exists (select 1 from public.restaurants r where r.id = v_restaurant_id)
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

create trigger restaurant_members_keep_one_owner
  before update or delete on public.restaurant_members
  for each row execute function private.keep_one_owner();

-- ---------------------------------------------------------------------------------------------
-- Feature gating (packages/shared/src/features.ts). Every restaurant has every feature in the MVP.
-- ---------------------------------------------------------------------------------------------

create function private.features()
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array[
    'ai_menu_chat', 'ai_menu_import', 'ai_theme', 'ordering', 'kitchen_printer', 'automations',
    'sms_messages', 'push_messages', 'loyalty_points', 'referrals', 'campaigns',
    'advanced_analytics', 'multi_location', 'pos_integration'
  ]
$$;

create function private.has_feature(p_restaurant_id uuid, p_feature text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_feature is null or not (p_feature = any (private.features())) then
    raise exception 'Unknown feature: %', coalesce(p_feature, 'null') using errcode = '22023';
  end if;
  return p_restaurant_id is not null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- staff, devices, dining_tables, qr_codes
-- ---------------------------------------------------------------------------------------------

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  -- bcrypt hash from extensions.crypt(). Never readable by clients (no column grant).
  pin_hash text check (pin_hash ~ '^\$2[abxy]\$'),
  active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id)
);

create index staff_restaurant_idx on public.staff (restaurant_id);

create trigger staff_set_updated_at
  before update on public.staff
  for each row execute function private.set_updated_at();

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 60),
  -- SHA-256 of the long-lived device token, hex. Never readable by clients.
  device_token_hash text not null unique check (device_token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users (id) on delete set null,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id)
);

create index devices_restaurant_idx on public.devices (restaurant_id);

create trigger devices_set_updated_at
  before update on public.devices
  for each row execute function private.set_updated_at();

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 30),
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, label),
  unique (id, restaurant_id)
);

create trigger dining_tables_set_updated_at
  before update on public.dining_tables
  for each row execute function private.set_updated_at();

create table public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  -- Short code in https://abar.food/q/<code>.
  code text not null unique default private.random_code(8)
    check (code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6,12}$'),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid,
  kind public.qr_kind not null default 'table',
  scan_count integer not null default 0 check (scan_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (table_id, restaurant_id)
    references public.dining_tables (id, restaurant_id) on delete cascade,
  constraint qr_codes_table_kind check ((kind = 'table') = (table_id is not null))
);

create index qr_codes_restaurant_idx on public.qr_codes (restaurant_id);
create index qr_codes_table_idx on public.qr_codes (table_id);

create trigger qr_codes_set_updated_at
  before update on public.qr_codes
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.staff enable row level security;
alter table public.devices enable row level security;
alter table public.dining_tables enable row level security;
alter table public.qr_codes enable row level security;

-- restaurants: members read and edit their restaurants. Creating one goes through the owner
-- onboarding function (phase W2); deleting one is a service-role operation (phase W9).
grant select on public.restaurants to authenticated;
grant update (
  name, timezone, address_line1, address_line2, city, region, postal_code, country, phone,
  cuisine, logo_path, theme, hours, ordering_mode, external_order_url, pos_provider,
  google_review_url, settings
) on public.restaurants to authenticated;

create policy "members read their restaurants"
  on public.restaurants for select to authenticated
  using ((select private.is_member(id)));

create policy "members update their restaurants"
  on public.restaurants for update to authenticated
  using ((select private.is_member(id)))
  with check ((select private.is_member(id)));

-- restaurant_members: members see who else runs the restaurant; owners manage the list.
grant select on public.restaurant_members to authenticated;
grant insert (restaurant_id, user_id, role) on public.restaurant_members to authenticated;
grant update (role) on public.restaurant_members to authenticated;
grant delete on public.restaurant_members to authenticated;

create policy "members read the member list"
  on public.restaurant_members for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "owners add members"
  on public.restaurant_members for insert to authenticated
  with check ((select private.is_member(restaurant_id, array['owner']::public.member_role[])));

create policy "owners change roles"
  on public.restaurant_members for update to authenticated
  using ((select private.is_member(restaurant_id, array['owner']::public.member_role[])))
  with check ((select private.is_member(restaurant_id, array['owner']::public.member_role[])));

create policy "owners remove members"
  on public.restaurant_members for delete to authenticated
  using ((select private.is_member(restaurant_id, array['owner']::public.member_role[])));

-- staff: members read names and status, and can deactivate. PINs are set and checked only by
-- security-definer functions (phase W7); pin_hash has no client grant at all.
grant select (id, restaurant_id, display_name, active, last_used_at, created_at, updated_at)
  on public.staff to authenticated;
grant update (display_name, active) on public.staff to authenticated;

create policy "members read staff"
  on public.staff for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "members update staff"
  on public.staff for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

-- devices: members see and revoke Orders screens. Signing a device in is phase W6.
grant select (id, restaurant_id, label, created_by, last_seen_at, revoked_at, created_at, updated_at)
  on public.devices to authenticated;
grant update (label, revoked_at) on public.devices to authenticated;

create policy "members read devices"
  on public.devices for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "members update devices"
  on public.devices for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

-- dining_tables and qr_codes: members manage them. Diners reach a table through its QR code
-- (phase W4), never by reading these tables.
grant select, delete on public.dining_tables to authenticated;
grant insert (restaurant_id, label, position, active) on public.dining_tables to authenticated;
grant update (label, position, active) on public.dining_tables to authenticated;

create policy "members read tables"
  on public.dining_tables for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "members add tables"
  on public.dining_tables for insert to authenticated
  with check ((select private.is_member(restaurant_id)));

create policy "members update tables"
  on public.dining_tables for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

create policy "members delete tables"
  on public.dining_tables for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.qr_codes to authenticated;
grant insert (restaurant_id, table_id, kind) on public.qr_codes to authenticated;
grant update (table_id, kind) on public.qr_codes to authenticated;

create policy "members read QR codes"
  on public.qr_codes for select to authenticated
  using ((select private.is_member(restaurant_id)));

create policy "members add QR codes"
  on public.qr_codes for insert to authenticated
  with check ((select private.is_member(restaurant_id)));

create policy "members update QR codes"
  on public.qr_codes for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

create policy "members delete QR codes"
  on public.qr_codes for delete to authenticated
  using ((select private.is_member(restaurant_id)));

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.is_valid_timezone(text) from public;
revoke all on function private.is_e164(text) from public;
revoke all on function private.is_https_url(text) from public;
revoke all on function private.is_valid_slug(text) from public;
revoke all on function private.is_member(uuid, public.member_role[]) from public;
revoke all on function private.keep_one_owner() from public;
revoke all on function private.features() from public;
revoke all on function private.has_feature(uuid, text) from public;

-- Policies, check constraints and column defaults run as the caller, so the helpers they call
-- must be executable by the client roles. None of them reveals data the caller could not read.
grant execute on function private.is_member(uuid, public.member_role[])
  to authenticated, service_role;
grant execute on function private.is_valid_timezone(text) to authenticated, service_role;
grant execute on function private.is_e164(text) to authenticated, service_role;
grant execute on function private.is_https_url(text) to authenticated, service_role;
grant execute on function private.is_valid_slug(text) to authenticated, service_role;
grant execute on function private.code_alphabet() to authenticated, service_role;
grant execute on function private.random_code(int) to authenticated, service_role;
grant execute on function private.has_feature(uuid, text) to authenticated, service_role;
grant execute on function private.features() to authenticated, service_role;
