-- App sign-in support (app milestone M2): phone sign-in with SMS codes, anonymous browsing
-- before claiming, the first-name step, the push permission primer and Profile settings.
-- See docs/DATA_MODEL.md, "Sign-in, consent and push".
--
-- * Anonymous sessions are role `authenticated` too. A function that needs a real account checks
--   both the JWT `is_anonymous` claim and `auth.users.is_anonymous` (private.require_user).
-- * Consent wordings live in the database with a hash the database checks itself; clients send
--   only the wording version, never a hash.
-- * An anonymous session that signs in to an existing account hands its orders, push tokens and
--   chat sessions over with a single-use merge ticket.
--
-- The new consent_source value 'app_push_primer' cannot be used in the transaction that adds it,
-- so nothing below names it as a typed enum literal: the plpgsql bodies compare sources as text.

-- ---------------------------------------------------------------------------------------------
-- consent_source: the app's push permission primer
-- ---------------------------------------------------------------------------------------------

alter type public.consent_source add value if not exists 'app_push_primer' after 'app_settings';

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

-- The signed-in caller's user id, or an error.
--   p_anonymous null:  any signed-in account, anonymous or not.
--   p_anonymous false: only an account that signed in with a phone number (or email). Refused
--                      when either the JWT or the account says anonymous, so a session from
--                      before the account was linked cannot slip through.
--   p_anonymous true:  only an anonymous session: the JWT and the account must both say so.
-- Called from security-definer functions, so it reads auth.users as their owner.
create function private.require_user(p_anonymous boolean default null)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_jwt_anonymous boolean := coalesce(((select auth.jwt()) -> 'is_anonymous') = 'true'::jsonb, false);
  v_account_anonymous boolean;
begin
  if v_user_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select coalesce(u.is_anonymous, false) into v_account_anonymous
  from auth.users u
  where u.id = v_user_id;
  if not found then
    raise exception 'Not signed in'
      using errcode = '42501', hint = 'The account no longer exists. Sign in again.';
  end if;

  if p_anonymous is false and (v_jwt_anonymous or v_account_anonymous) then
    raise exception 'Not available to an anonymous session'
      using errcode = '42501', hint = 'Sign in with a phone number first.';
  end if;
  if p_anonymous is true and not (v_jwt_anonymous and v_account_anonymous) then
    raise exception 'Only an anonymous session can do this' using errcode = '42501';
  end if;
  return v_user_id;
end;
$$;

comment on function private.require_user(boolean) is
  'The signed-in caller''s user id, or a 42501 error. p_anonymous: null any account, false a real (non-anonymous) account, true an anonymous session only.';

-- The format push_tokens.expo_push_token checks, plus a length limit for anything a client sends.
-- Never null: a missing token is not a valid token.
create function private.is_expo_push_token(p_token text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    length(p_token) <= 200 and p_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$',
    false
  )
$$;

comment on function private.is_expo_push_token(text) is
  'Whether a text is an Expo push token in the format push_tokens accepts (and at most 200 characters).';

-- ---------------------------------------------------------------------------------------------
-- consent_wordings (immutable)
-- ---------------------------------------------------------------------------------------------

create table public.consent_wordings (
  -- Same rule as consents.wording_version, which records it.
  version text primary key check (length(version) between 1 and 40),
  channel public.consent_channel not null,
  locale text not null check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  -- The exact statement shown, as in packages/shared/src/copy (consent-wordings.ts).
  body text not null check (length(btrim(body)) between 1 and 4000),
  -- SHA-256 of the UTF-8 body, lowercase hex. The database checks it on every insert.
  body_sha256 text not null,
  created_at timestamptz not null default now(),
  constraint consent_wordings_body_sha256 check (
    body_sha256 = encode(extensions.digest(convert_to(body, 'UTF8'), 'sha256'), 'hex')
  )
);

comment on table public.consent_wordings is
  'Every consent statement ever shown, by version. Immutable; new versions come only from migrations. update_consent() records the version and this hash.';
comment on column public.consent_wordings.body_sha256 is
  'Lowercase hex SHA-256 of the UTF-8 body. A check constraint recomputes it, so a row cannot carry a wrong hash.';

create trigger consent_wordings_append_only
  before update or delete on public.consent_wordings
  for each row execute function private.prevent_change();

-- The push statement, word for word as en.consent.push in packages/shared/src/copy/en.ts.
-- packages/shared/src/db/schema-sync.test.ts checks the text, version, channel and locale, and
-- the check constraint above checks the hash.
insert into public.consent_wordings (version, channel, locale, body, body_sha256) values (
  'push-2026-12',
  'push',
  'en',
  'Abar may send notifications to this phone about your rewards at the restaurants you visit, such as when a reward is ready, before one expires, and on your birthday. You can turn them off at any time in your profile or in your phone''s settings.',
  '550dffc47bcfc62cff829a7e1f8e2f8eba0d9b6ac7ccaca6ba1b7ca9c450e9f9'
);

-- ---------------------------------------------------------------------------------------------
-- merge_tickets (server only)
-- ---------------------------------------------------------------------------------------------

create table public.merge_tickets (
  -- SHA-256 of the ticket token, lowercase hex. The token itself is never stored.
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  -- The anonymous account whose things move.
  from_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  -- The account that received them. Null again if that account is later deleted.
  redeemed_by uuid references auth.users (id) on delete set null,
  constraint merge_tickets_expiry_after_creation check (expires_at > created_at),
  constraint merge_tickets_redeemer_has_date check (redeemed_by is null or redeemed_at is not null)
);

comment on table public.merge_tickets is
  'Single-use tickets that move an anonymous session''s orders, push tokens and chat sessions to the account it signs in to. Written only by create_merge_ticket() and redeem_merge_ticket(); no client access.';

create index merge_tickets_from_user_idx on public.merge_tickets (from_user_id);
create index merge_tickets_redeemed_by_idx on public.merge_tickets (redeemed_by);

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.consent_wordings enable row level security;
alter table public.merge_tickets enable row level security;

-- consent_wordings: no client access. Clients carry the statements in @tekmadev/abar-shared and
-- send only the version; update_consent() looks the hash up itself. Server code may read them;
-- nobody but a migration adds one.
revoke all on public.consent_wordings from anon, authenticated, service_role;
grant select on public.consent_wordings to service_role;

-- merge_tickets: no client access at all (no grants, no policies). Only the two functions below
-- touch it; the service role keeps its default access for a later cleanup job.
revoke all on public.merge_tickets from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- register_push_token and unregister_push_token
-- ---------------------------------------------------------------------------------------------

create function public.register_push_token(
  p_expo_push_token text,
  p_platform public.push_platform,
  -- Optional; the default lets the generated types leave it out.
  p_app_version text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user();
  v_app_version text := nullif(btrim(p_app_version), '');
begin
  if not private.is_expo_push_token(p_expo_push_token) then
    raise exception 'Malformed Expo push token'
      using errcode = '22023', hint = 'Send the token Expo returned, such as ExponentPushToken[...].';
  end if;
  if p_platform is null then
    raise exception 'Platform is required' using errcode = '22023';
  end if;
  if length(v_app_version) > 40 then
    raise exception 'App version is longer than 40 characters' using errcode = '22023';
  end if;

  -- A token belongs to one phone. When another account signs in on that phone, it moves.
  insert into public.push_tokens as t (user_id, expo_push_token, platform, app_version, last_seen_at)
  values (v_user_id, p_expo_push_token, p_platform, v_app_version, now())
  on conflict (expo_push_token) do update set
    user_id = excluded.user_id,
    platform = excluded.platform,
    app_version = excluded.app_version,
    disabled_at = null,
    last_seen_at = excluded.last_seen_at,
    updated_at = now();
end;
$$;

comment on function public.register_push_token(text, public.push_platform, text) is
  'Saves this phone''s Expo push token for the caller (anonymous sessions too). A token already saved for another account moves to the caller, and a disabled token is enabled again. 22023 for a malformed token, a missing platform or an app version over 40 characters.';

-- Knowing the token is the proof: the app may call this after its session has ended.
create function public.unregister_push_token(p_expo_push_token text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_expo_push_token(p_expo_push_token) then
    raise exception 'Malformed Expo push token'
      using errcode = '22023', hint = 'Send the token Expo returned, such as ExponentPushToken[...].';
  end if;

  -- Disable rather than delete; registering again clears disabled_at. A token with no row, or
  -- one already disabled, is left as it is.
  update public.push_tokens t
  set disabled_at = now()
  where t.expo_push_token = p_expo_push_token and t.disabled_at is null;
end;
$$;

comment on function public.unregister_push_token(text) is
  'Disables a push token (sets disabled_at). Callable signed in or not: knowing the token is the proof. An unknown token is a quiet no-op; a malformed or missing one is a 22023 error.';

-- ---------------------------------------------------------------------------------------------
-- ensure_guest
-- ---------------------------------------------------------------------------------------------

create function public.ensure_guest(p_first_name text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_phone text;
  v_phone_confirmed_at timestamptz;
  v_phone_e164 text;
  v_first_name text := btrim(p_first_name);
  v_guest_id uuid;
begin
  select u.phone, u.phone_confirmed_at into v_phone, v_phone_confirmed_at
  from auth.users u
  where u.id = v_user_id;
  if coalesce(v_phone, '') = '' or v_phone_confirmed_at is null then
    raise exception 'Phone number not confirmed'
      using errcode = '42501', hint = 'Sign in with the code sent to the phone first.';
  end if;

  -- Supabase Auth stores the number without its leading plus.
  v_phone_e164 := '+' || ltrim(v_phone, '+');
  if private.is_e164(v_phone_e164) is not true then
    raise exception 'The account phone number is not a valid E.164 number' using errcode = '22023';
  end if;

  -- An existing profile is returned unchanged; the name is used only to create one.
  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  if v_guest_id is not null then
    return v_guest_id;
  end if;

  if v_first_name is null
    or length(v_first_name) not between 1 and 60
    or v_first_name ~ '[[:cntrl:]]'
  then
    raise exception 'First name must be 1 to 60 characters'
      using errcode = '22023', hint = 'Use letters, spaces and punctuation, no line breaks.';
  end if;

  -- guests.user_id is unique, so two calls at once create one row and both return it.
  insert into public.guests (user_id, first_name, phone_e164)
  values (v_user_id, v_first_name, v_phone_e164)
  on conflict (user_id) do nothing
  returning id into v_guest_id;

  if v_guest_id is null then
    select g.id into strict v_guest_id from public.guests g where g.user_id = v_user_id;
  end if;
  return v_guest_id;
end;
$$;

comment on function public.ensure_guest(text) is
  'Returns the caller''s guest id, creating the guest from the confirmed phone number and the trimmed first name (1 to 60 characters) if there is none. Needs a non-anonymous account with a confirmed phone. An existing guest is returned unchanged.';

-- ---------------------------------------------------------------------------------------------
-- update_consent
-- ---------------------------------------------------------------------------------------------

create function public.update_consent(
  p_restaurant_id uuid,
  p_channel public.consent_channel,
  p_granted boolean,
  p_wording_version text,
  p_source public.consent_source
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_guest_id uuid;
  v_wording public.consent_wordings;
  v_consent_id uuid;
begin
  -- Claims, STOP and START replies and admin changes are recorded by their own server code.
  -- Compared as text: see the note at the top of this migration.
  if p_source is null or p_source::text not in ('web_settings', 'app_settings', 'app_push_primer') then
    raise exception 'Consent source % is not allowed here', coalesce(p_source::text, 'null')
      using errcode = '22023', hint = 'Use web_settings, app_settings or app_push_primer.';
  end if;
  if p_channel is null or p_granted is null then
    raise exception 'Channel and granted are required' using errcode = '22023';
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  if v_guest_id is null then
    raise exception 'No guest profile for this account'
      using errcode = '42501', hint = 'Call ensure_guest() first.';
  end if;

  select * into v_wording from public.consent_wordings w where w.version = p_wording_version;
  if not found then
    raise exception 'Unknown consent wording version: %', coalesce(p_wording_version, 'null')
      using errcode = '22023';
  end if;
  if v_wording.channel <> p_channel then
    raise exception 'Consent wording % is for %, not %', v_wording.version, v_wording.channel, p_channel
      using errcode = '22023';
  end if;

  -- A restaurant's own consent needs a relationship with it. An unknown restaurant gets the
  -- same answer, so this never reveals which restaurants exist.
  if p_restaurant_id is not null and not exists (
    select 1
    from public.guest_restaurants gr
    where gr.guest_id = v_guest_id and gr.restaurant_id = p_restaurant_id
  ) then
    raise exception 'No relationship with this restaurant'
      using errcode = '42501', hint = 'Consent for a restaurant follows a visit or claim there.';
  end if;

  insert into public.consents (
    guest_id, restaurant_id, channel, granted, wording_version, wording_text_hash, source
  ) values (
    v_guest_id, p_restaurant_id, p_channel, p_granted, v_wording.version, v_wording.body_sha256,
    p_source
  )
  returning id into v_consent_id;
  return v_consent_id;
end;
$$;

comment on function public.update_consent(uuid, public.consent_channel, boolean, text, public.consent_source) is
  'Appends a consent change for the caller''s guest profile and returns the new consents id. p_restaurant_id null means Abar-wide. Records the wording version and the hash stored in consent_wordings. Sources: web_settings, app_settings, app_push_primer.';

-- ---------------------------------------------------------------------------------------------
-- create_merge_ticket and redeem_merge_ticket
-- ---------------------------------------------------------------------------------------------
-- The flow: an anonymous session (A) verifies a phone number that already belongs to another
-- account (B). The app cannot link the number to A, so, still signed in as A, it calls
-- create_merge_ticket(); then it signs in to B and calls redeem_merge_ticket(token). A's orders,
-- push tokens and chat sessions move to B. A stays in auth.users for a later cleanup job.

create function public.create_merge_ticket()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(true);
  v_token text;
begin
  -- One at a time per account, so the limit holds under concurrent calls.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('abar.merge_ticket:' || v_user_id::text, 0)
  );

  if (
    select count(*)
    from public.merge_tickets t
    where t.from_user_id = v_user_id and t.redeemed_at is null and t.expires_at > now()
  ) >= 5 then
    raise exception 'Too many open merge tickets'
      using errcode = '23514', hint = 'Use an open ticket, or wait for one to expire (10 minutes).';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.merge_tickets (token_hash, from_user_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_user_id, now() + interval '10 minutes');
  return v_token;
end;
$$;

comment on function public.create_merge_ticket() is
  'Anonymous sessions only. Returns a single-use token (64 lowercase hex characters) that expires in 10 minutes; only its SHA-256 is stored. At most 5 open tickets per account.';

create function public.redeem_merge_ticket(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_ticket public.merge_tickets;
  v_from_anonymous boolean;
  v_guest_id uuid;
  v_orders_moved integer;
  v_orders_skipped integer;
  v_push_tokens_moved integer;
  v_chat_sessions_moved integer;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Malformed merge ticket' using errcode = '22023';
  end if;

  -- The row lock makes the ticket single use: a second redeem waits here, then sees it used.
  select * into v_ticket
  from public.merge_tickets t
  where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then
    raise exception 'Unknown merge ticket' using errcode = '22023';
  end if;
  if v_ticket.redeemed_at is not null then
    raise exception 'This merge ticket was already used' using errcode = '23514';
  end if;
  if v_ticket.expires_at <= now() then
    raise exception 'This merge ticket has expired'
      using errcode = '23514', hint = 'Create a new ticket from the anonymous session.';
  end if;
  if v_ticket.from_user_id = v_user_id then
    raise exception 'A merge ticket cannot be redeemed by the account that made it'
      using errcode = '23514';
  end if;
  select u.is_anonymous into v_from_anonymous from auth.users u where u.id = v_ticket.from_user_id;
  if v_from_anonymous is not true then
    raise exception 'The account that made this merge ticket is no longer anonymous'
      using errcode = '23514';
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;

  -- Orders. An order's idempotency key is unique per account and never changes, so an order whose
  -- key the caller already used stays behind (counted as skipped). guest_id is null for an
  -- anonymous diner until they claim; it is set only where the caller's guest already has a
  -- relationship with that restaurant, so a merge never links a guest to a restaurant they have
  -- not claimed at.
  update public.orders o
  set
    user_id = v_user_id,
    guest_id = coalesce(o.guest_id, (
      select gr.guest_id
      from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.restaurant_id = o.restaurant_id
    ))
  where o.user_id = v_ticket.from_user_id
    and not exists (
      select 1
      from public.orders mine
      where mine.user_id = v_user_id and mine.idempotency_key = o.idempotency_key
    );
  get diagnostics v_orders_moved = row_count;

  select count(*) into v_orders_skipped
  from public.orders o
  where o.user_id = v_ticket.from_user_id;

  update public.push_tokens t
  set user_id = v_user_id
  where t.user_id = v_ticket.from_user_id;
  get diagnostics v_push_tokens_moved = row_count;

  -- AI chat sessions follow the same guest rule as orders.
  update public.chat_sessions c
  set
    user_id = v_user_id,
    guest_id = coalesce(c.guest_id, (
      select gr.guest_id
      from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.restaurant_id = c.restaurant_id
    ))
  where c.user_id = v_ticket.from_user_id;
  get diagnostics v_chat_sessions_moved = row_count;

  update public.merge_tickets t
  set redeemed_at = now(), redeemed_by = v_user_id
  where t.token_hash = v_ticket.token_hash;

  return jsonb_build_object(
    'orders_moved', v_orders_moved,
    'orders_skipped', v_orders_skipped,
    'push_tokens_moved', v_push_tokens_moved,
    'chat_sessions_moved', v_chat_sessions_moved
  );
end;
$$;

comment on function public.redeem_merge_ticket(text) is
  'Non-anonymous accounts only. Moves the ticket''s anonymous account''s orders, push tokens and AI chat sessions to the caller and marks the ticket used. Returns {orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved}.';

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.require_user(boolean) from public;
revoke all on function private.is_expo_push_token(text) from public;

revoke all on function public.register_push_token(text, public.push_platform, text)
  from public, anon, authenticated, service_role;
revoke all on function public.unregister_push_token(text)
  from public, anon, authenticated, service_role;
revoke all on function public.ensure_guest(text) from public, anon, authenticated, service_role;
revoke all on function public.update_consent(
  uuid, public.consent_channel, boolean, text, public.consent_source
) from public, anon, authenticated, service_role;
revoke all on function public.create_merge_ticket() from public, anon, authenticated, service_role;
revoke all on function public.redeem_merge_ticket(text)
  from public, anon, authenticated, service_role;

-- Every one of these acts for the signed-in caller (auth.uid()), so the service role has no use
-- for them.
grant execute on function public.register_push_token(text, public.push_platform, text)
  to authenticated;
grant execute on function public.unregister_push_token(text) to anon, authenticated;
grant execute on function public.ensure_guest(text) to authenticated;
grant execute on function public.update_consent(
  uuid, public.consent_channel, boolean, text, public.consent_source
) to authenticated;
grant execute on function public.create_merge_ticket() to authenticated;
grant execute on function public.redeem_merge_ticket(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- rls_auto_enable() on hosted projects
-- ---------------------------------------------------------------------------------------------
-- A Supabase dashboard setting creates public.rls_auto_enable(), an event-trigger function that
-- anon can execute (the security advisor flags it). It exists only where that setting was used,
-- never locally or in CI, so this is a no-op there. If the migration role cannot revoke (it
-- does not own the function), the deploy goes on and the warning says what to do by hand.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
exception when insufficient_privilege then
  raise warning 'Could not revoke execute on public.rls_auto_enable(): %', sqlerrm
    using hint = 'Run the revoke as the function''s owner.';
end;
$$;
