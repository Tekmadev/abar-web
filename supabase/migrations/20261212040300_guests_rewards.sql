-- W1: diners, consent, offers, rewards and points (build plan section 7.3).
--
-- Guest rows are written by security-definer functions (claim in phase W4, settings in the app
-- phases), never by direct inserts. consents, points_ledger and redemption_attempts are
-- append-only for everyone, the service role included. Foreign-key cascades into them (deleting a
-- guest or a restaurant) therefore fail unless a documented admin function allows them for its
-- own transaction (private.prevent_change); deleting accounts and restaurants is designed in
-- phases W8 and W9.

-- ---------------------------------------------------------------------------------------------
-- guests and guest_restaurants
-- ---------------------------------------------------------------------------------------------

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  first_name text not null check (length(btrim(first_name)) between 1 and 60),
  -- Verified by the SMS code at claim time.
  phone_e164 text not null check (private.is_e164(phone_e164)),
  birthday_month smallint check (birthday_month between 1 and 12),
  birthday_day smallint check (birthday_day between 1 and 31),
  birthday_year smallint check (birthday_year between 1900 and 2100),
  email text check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  dietary_prefs text[] not null default '{}' check (
    cardinality(dietary_prefs) <= 20 and private.are_tag_codes(dietary_prefs)
  ),
  locale text not null default 'en' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guests_birthday_month_and_day
    check ((birthday_month is null) = (birthday_day is null)),
  constraint guests_birthday_year_needs_day check (birthday_year is null or birthday_day is not null),
  constraint guests_birthday_day_fits_month check (
    birthday_day is null or birthday_day <= case
      when birthday_month = 2 then 29
      when birthday_month in (4, 6, 9, 11) then 30
      else 31
    end
  )
);

create index guests_phone_idx on public.guests (phone_e164);

create trigger guests_set_updated_at
  before update on public.guests
  for each row execute function private.set_updated_at();

create table public.guest_restaurants (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  first_seen_at timestamptz not null default now(),
  last_visit_at timestamptz,
  visit_count integer not null default 0 check (visit_count >= 0),
  -- Derived from points_ledger by trigger. Never written directly.
  points_balance integer not null default 0 check (points_balance >= 0),
  source_qr_code text references public.qr_codes (code) on delete set null on update cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (guest_id, restaurant_id)
);

create index guest_restaurants_restaurant_idx on public.guest_restaurants (restaurant_id);

create trigger guest_restaurants_set_updated_at
  before update on public.guest_restaurants
  for each row execute function private.set_updated_at();

-- Whether the signed-in user is this guest.
create function private.is_guest(p_guest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.guests g where g.id = p_guest_id and g.user_id = (select auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- consents (append-only) and current_consents
-- ---------------------------------------------------------------------------------------------

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  -- Orders the history when two rows share a timestamp.
  seq bigint generated always as identity unique,
  guest_id uuid not null references public.guests (id) on delete cascade,
  -- Null for Abar-wide consent.
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  channel public.consent_channel not null,
  granted boolean not null,
  wording_version text not null check (length(wording_version) between 1 and 40),
  -- SHA-256 of the exact wording shown, hex.
  wording_text_hash text not null check (wording_text_hash ~ '^[0-9a-f]{64}$'),
  source public.consent_source not null,
  ip inet,
  user_agent text check (length(user_agent) <= 500),
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.consents is
  'Append-only consent history. The current state is the latest row per guest, restaurant and channel (current_consents).';

create index consents_lookup_idx
  on public.consents (guest_id, restaurant_id, channel, created_at desc, seq desc);
create index consents_restaurant_idx on public.consents (restaurant_id);

create trigger consents_append_only
  before update or delete on public.consents
  for each row execute function private.prevent_change();

create view public.current_consents
with (security_invoker = true)
as
  select distinct on (guest_id, restaurant_id, channel)
    guest_id, restaurant_id, channel, granted, wording_version, source, created_at
  from public.consents
  order by guest_id, restaurant_id, channel, created_at desc, seq desc;

comment on view public.current_consents is
  'Latest consent per guest, restaurant and channel. Row level security of consents applies.';

-- ---------------------------------------------------------------------------------------------
-- offers and rewards
-- ---------------------------------------------------------------------------------------------

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.offer_kind not null,
  title text not null check (length(btrim(title)) between 1 and 80),
  reward_description text not null check (length(btrim(reward_description)) between 1 and 300),
  reward_item_id uuid references public.menu_items (id) on delete set null,
  min_spend_cents integer check (min_spend_cents between 0 and 10000000),
  dine_in_only boolean not null default false,
  -- 0 is Sunday. Null means every day.
  valid_days smallint[] check (
    cardinality(valid_days) between 1 and 7 and valid_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
  ),
  valid_start_time time,
  valid_end_time time,
  expiry_days integer not null default 14 check (expiry_days between 1 and 365),
  per_guest_limit integer not null default 1 check (per_guest_limit between 1 and 100),
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  constraint offers_time_window_pair
    check ((valid_start_time is null) = (valid_end_time is null)),
  constraint offers_time_window_not_empty
    check (valid_start_time is null or valid_start_time <> valid_end_time),
  constraint offers_dates_in_order check (ends_at is null or starts_at is null or starts_at < ends_at)
);

create index offers_restaurant_idx on public.offers (restaurant_id, kind) where active;

-- One active welcome offer per restaurant: it is the offer a first-time guest sees.
create unique index offers_one_active_welcome
  on public.offers (restaurant_id) where active and kind = 'welcome';

create trigger offers_set_updated_at
  before update on public.offers
  for each row execute function private.set_updated_at();

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null,
  guest_id uuid not null references public.guests (id) on delete cascade,
  restaurant_id uuid not null,
  -- 6 characters (section 7.6), shown as ABC-123.
  code text not null check (code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$'),
  status public.reward_status not null default 'active',
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_by_staff_id uuid,
  redeemed_device_id uuid,
  -- The offer's rules when the reward was issued, so later edits never change a guest's reward.
  rules_snapshot jsonb not null check (jsonb_typeof(rules_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (offer_id, restaurant_id) references public.offers (id, restaurant_id),
  foreign key (redeemed_by_staff_id, restaurant_id)
    references public.staff (id, restaurant_id) on delete set null (redeemed_by_staff_id),
  foreign key (redeemed_device_id, restaurant_id)
    references public.devices (id, restaurant_id) on delete set null (redeemed_device_id),
  constraint rewards_expiry_after_issue check (expires_at > issued_at),
  constraint rewards_redeemed_has_date check ((status = 'redeemed') = (redeemed_at is not null))
);

-- A code is unique among a restaurant's active rewards.
create unique index rewards_active_code_per_restaurant
  on public.rewards (restaurant_id, code) where status = 'active';
create index rewards_guest_idx on public.rewards (guest_id, status);
create index rewards_offer_idx on public.rewards (offer_id);
create index rewards_restaurant_status_idx on public.rewards (restaurant_id, status, expires_at);

create trigger rewards_set_updated_at
  before update on public.rewards
  for each row execute function private.set_updated_at();

-- Every redeem attempt, successful or not, for abuse detection and rate limits (append-only).
create table public.redemption_attempts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  code_tried text not null check (length(code_tried) <= 20),
  result public.redemption_result not null,
  reward_id uuid references public.rewards (id) on delete set null,
  staff_id uuid,
  device_id uuid,
  ip inet,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (staff_id, restaurant_id)
    references public.staff (id, restaurant_id) on delete set null (staff_id),
  foreign key (device_id, restaurant_id)
    references public.devices (id, restaurant_id) on delete set null (device_id)
);

create index redemption_attempts_restaurant_idx
  on public.redemption_attempts (restaurant_id, created_at desc);
create index redemption_attempts_device_idx
  on public.redemption_attempts (device_id, created_at desc);

create trigger redemption_attempts_append_only
  before update or delete on public.redemption_attempts
  for each row execute function private.prevent_change();

-- ---------------------------------------------------------------------------------------------
-- points_ledger (append-only) and the balance trigger
-- ---------------------------------------------------------------------------------------------

create table public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  guest_id uuid not null references public.guests (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  delta integer not null check (delta <> 0 and delta between -100000 and 100000),
  reason public.points_reason not null,
  -- References orders once that table exists (next migration).
  order_id uuid,
  -- A plain id, so the history survives deleted accounts.
  created_by uuid,
  created_at timestamptz not null default clock_timestamp()
);

create index points_ledger_guest_idx on public.points_ledger (guest_id, restaurant_id, seq);
create index points_ledger_restaurant_idx on public.points_ledger (restaurant_id, created_at desc);

create trigger points_ledger_append_only
  before update or delete on public.points_ledger
  for each row execute function private.prevent_change();

-- Keeps guest_restaurants.points_balance equal to the sum of the ledger. A balance can never go
-- below zero: the check on guest_restaurants fails the insert instead.
create function private.apply_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.guest_restaurants (guest_id, restaurant_id)
  values (new.guest_id, new.restaurant_id)
  on conflict (guest_id, restaurant_id) do nothing;

  update public.guest_restaurants
  set points_balance = points_balance + new.delta
  where guest_id = new.guest_id and restaurant_id = new.restaurant_id;
  return null;
end;
$$;

create trigger points_ledger_apply
  after insert on public.points_ledger
  for each row execute function private.apply_points();

-- ---------------------------------------------------------------------------------------------
-- referrals (the feature arrives in P1)
-- ---------------------------------------------------------------------------------------------

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_guest_id uuid not null references public.guests (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  code text not null unique default private.random_code(8)
    check (code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6,12}$'),
  referred_guest_id uuid references public.guests (id) on delete set null,
  status public.referral_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint referrals_not_self check (referred_guest_id is distinct from referrer_guest_id)
);

create index referrals_referrer_idx on public.referrals (referrer_guest_id);
create index referrals_restaurant_idx on public.referrals (restaurant_id);

create trigger referrals_set_updated_at
  before update on public.referrals
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.guests enable row level security;
alter table public.guest_restaurants enable row level security;
alter table public.consents enable row level security;
alter table public.offers enable row level security;
alter table public.rewards enable row level security;
alter table public.redemption_attempts enable row level security;
alter table public.points_ledger enable row level security;
alter table public.referrals enable row level security;

-- guests: a guest reads and edits their own profile. Restaurants never read this table: guest
-- lists go through functions that return only what a restaurant may see (phase P1).
-- The phone number changes only through a new SMS verification.
grant select on public.guests to authenticated;
grant update (first_name, birthday_month, birthday_day, birthday_year, email, dietary_prefs, locale)
  on public.guests to authenticated;

create policy "guests read their own profile"
  on public.guests for select to authenticated
  using (user_id = (select auth.uid()));
create policy "guests update their own profile"
  on public.guests for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- guest_restaurants: the guest and the restaurant's members read it; only server code writes.
grant select on public.guest_restaurants to authenticated;

create policy "guests read their own restaurants"
  on public.guest_restaurants for select to authenticated
  using ((select private.is_guest(guest_id)));
create policy "members read their guests' visits"
  on public.guest_restaurants for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- consents: the guest reads their own history. Inserts happen only in the claim and settings
-- functions; there is no update or delete for anyone.
grant select on public.consents to authenticated;
grant select on public.current_consents to authenticated;

create policy "guests read their own consents"
  on public.consents for select to authenticated
  using ((select private.is_guest(guest_id)));

-- offers: members manage their offers. Diners see the active welcome offer through
-- get_restaurant_profile().
grant select, delete on public.offers to authenticated;
grant insert (
  restaurant_id, kind, title, reward_description, reward_item_id, min_spend_cents, dine_in_only,
  valid_days, valid_start_time, valid_end_time, expiry_days, per_guest_limit, active, starts_at,
  ends_at
) on public.offers to authenticated;
grant update (
  title, reward_description, reward_item_id, min_spend_cents, dine_in_only, valid_days,
  valid_start_time, valid_end_time, expiry_days, per_guest_limit, active, starts_at, ends_at
) on public.offers to authenticated;

create policy "members read offers"
  on public.offers for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add offers"
  on public.offers for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update offers"
  on public.offers for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
-- An offer that has issued rewards cannot be deleted (foreign key); deactivate it instead.
create policy "members delete offers"
  on public.offers for delete to authenticated
  using ((select private.is_member(restaurant_id)));

-- rewards: the guest and the restaurant's members read them. Issuing (W4), redeeming (W7) and
-- voiding are functions.
grant select on public.rewards to authenticated;

create policy "guests read their own rewards"
  on public.rewards for select to authenticated
  using ((select private.is_guest(guest_id)));
create policy "members read their restaurant's rewards"
  on public.rewards for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- redemption_attempts: members read their restaurant's log. Inserts happen only in the redeem
-- function.
grant select on public.redemption_attempts to authenticated;

create policy "members read redemption attempts"
  on public.redemption_attempts for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- points_ledger: the guest and the restaurant's members read it; only server code inserts.
grant select on public.points_ledger to authenticated;

create policy "guests read their own points"
  on public.points_ledger for select to authenticated
  using ((select private.is_guest(guest_id)));
create policy "members read their restaurant's points"
  on public.points_ledger for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- referrals: the referrer and the restaurant's members read them; only server code writes.
grant select on public.referrals to authenticated;

create policy "guests read their own referrals"
  on public.referrals for select to authenticated
  using ((select private.is_guest(referrer_guest_id)));
create policy "members read their restaurant's referrals"
  on public.referrals for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.is_guest(uuid) from public;
revoke all on function private.apply_points() from public;

grant execute on function private.is_guest(uuid) to authenticated, service_role;
