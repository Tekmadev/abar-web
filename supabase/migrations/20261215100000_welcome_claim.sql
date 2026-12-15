-- Welcome gift with sign-up (W4, screens A1 to A3). See docs/DATA_MODEL.md, "Sign-up and the
-- welcome gift".
--
-- A diner claims a restaurant's welcome gift with an account: a phone number confirmed by a texted
-- code (or Google, then the phone), then their first name, a required email, an optional birthday,
-- a required box that accepts the terms of use and the privacy notice, and a separate optional box
-- for offers from the restaurant (Shajeed, 2026-12-15). The web and the app call the same
-- functions.
--
-- * legal_versions: every version of the terms of use and the privacy notice ever published, with
--   the SHA-256 of its text (LEGAL_TEXT_SHA256 in packages/shared). Immutable, like
--   consent_wordings; new versions come from migrations.
-- * legal_acceptances: who accepted which versions, when and where. Append-only.
-- * consent_wordings: the offers box. One statement covers texts and emails, so it is stored once
--   per channel, with the same text. Its {restaurant} placeholder is the restaurant's name, which
--   the consent row records by id.
-- * complete_sign_up(...): saves the sign-up details for the caller (creating the guest from the
--   confirmed phone, like ensure_guest) and records the accepted versions.
-- * claim_welcome(...): issues the restaurant's welcome gift, once per phone number per
--   restaurant, and answers with what happened. A second claim with the same number returns the
--   reward already issued. The welcome message is queued when the restaurant's welcome
--   automation is on; it stays `scheduled` until sending is built (W8).
-- * get_my_rewards(): the caller's rewards with their offer and restaurant, for the reward page.
--
-- The phone number never comes from a client: every function reads it from the confirmed account.

-- ---------------------------------------------------------------------------------------------
-- legal_versions (immutable)
-- ---------------------------------------------------------------------------------------------

create table public.legal_versions (
  -- The same form restaurant_leads accepts: <page>-<year>-<month>.
  version text primary key
    check (version ~ '^(terms|privacy)-[0-9]{4}-(0[1-9]|1[0-2])$'),
  document text not null check (document in ('terms', 'privacy')),
  -- SHA-256 of the published text, lowercase hex (legal.test.ts says how the text is put together).
  text_sha256 text not null check (text_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  constraint legal_versions_names_its_document check (starts_with(version, document || '-'))
);

comment on table public.legal_versions is
  'Every published version of the terms of use and the privacy notice, with the SHA-256 of its text (LEGAL_TEXT_SHA256 in packages/shared). Immutable; new versions come only from migrations.';

create trigger legal_versions_append_only
  before update or delete on public.legal_versions
  for each row execute function private.prevent_change();

-- packages/shared/src/db/schema-sync.test.ts checks these against LEGAL_TEXT_SHA256.
insert into public.legal_versions (version, document, text_sha256) values
  ('terms-2026-12', 'terms', '09bc00e295c071c977ee4620a84c9bce9ca470fc1e655d92778b65c0cbe456f0'),
  ('privacy-2026-12', 'privacy', '2da2e39a3bba9a2e61852ef40e946c3d28357afa3caa9d66b831c53abbf7ef4c');

-- ---------------------------------------------------------------------------------------------
-- legal_acceptances (append-only)
-- ---------------------------------------------------------------------------------------------

create type public.legal_acceptance_source as enum ('web_sign_up', 'app_sign_up');

create table public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  -- Orders the history when two rows share a timestamp.
  seq bigint generated always as identity unique,
  guest_id uuid not null references public.guests (id) on delete cascade,
  terms_version text not null references public.legal_versions (version),
  privacy_version text not null references public.legal_versions (version),
  source public.legal_acceptance_source not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint legal_acceptances_terms_is_terms check (starts_with(terms_version, 'terms-')),
  constraint legal_acceptances_privacy_is_privacy check (starts_with(privacy_version, 'privacy-'))
);

comment on table public.legal_acceptances is
  'Append-only record of each time a guest accepted the terms of use and the privacy notice, with the versions shown. Written only by complete_sign_up().';

create index legal_acceptances_guest_idx on public.legal_acceptances (guest_id, created_at desc, seq desc);

create trigger legal_acceptances_append_only
  before update or delete on public.legal_acceptances
  for each row execute function private.prevent_change();

-- ---------------------------------------------------------------------------------------------
-- consent_wordings: the offers box at sign-up
-- ---------------------------------------------------------------------------------------------

-- Word for word as en.consent.promo in packages/shared/src/copy/en.ts (CONSENT_WORDINGS.promoSms
-- and promoEmail). One box, one statement, a row for each channel it covers.
insert into public.consent_wordings (version, channel, locale, body, body_sha256) values
  (
    'promo-sms-2026-12',
    'sms',
    'en',
    '{restaurant} may send me offers and news by text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can reply STOP or unsubscribe at any time.',
    '3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01'
  ),
  (
    'promo-email-2026-12',
    'email',
    'en',
    '{restaurant} may send me offers and news by text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can reply STOP or unsubscribe at any time.',
    '3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01'
  );

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

-- The caller's confirmed phone number in E.164, or a 42501 error. Supabase Auth stores the number
-- without its leading plus.
create function private.confirmed_phone(p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_confirmed_at timestamptz;
  v_e164 text;
begin
  select u.phone, u.phone_confirmed_at into v_phone, v_confirmed_at
  from auth.users u
  where u.id = p_user_id;
  if coalesce(v_phone, '') = '' or v_confirmed_at is null then
    raise exception 'Phone number not confirmed'
      using errcode = '42501', hint = 'Confirm the phone number with the code sent to it first.';
  end if;
  v_e164 := '+' || ltrim(v_phone, '+');
  if private.is_e164(v_e164) is not true then
    raise exception 'The account phone number is not a valid E.164 number' using errcode = '22023';
  end if;
  return v_e164;
end;
$$;

comment on function private.confirmed_phone(uuid) is
  'The account''s confirmed phone number in E.164, or a 42501 error when it has none.';

-- Whether a guest has finished signing up: an email and at least one accepted terms and privacy
-- notice. The app's first-name step (ensure_guest) makes a guest without either.
create function private.is_signed_up(p_guest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.guests g
    where g.id = p_guest_id
      and g.email is not null
      and exists (select 1 from public.legal_acceptances a where a.guest_id = g.id)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- complete_sign_up
-- ---------------------------------------------------------------------------------------------

create function public.complete_sign_up(
  p_first_name text,
  p_email text,
  p_terms_version text,
  p_privacy_version text,
  p_source text,
  p_birthday_month integer default null,
  p_birthday_day integer default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_phone text := private.confirmed_phone(v_user_id);
  v_first_name text := btrim(p_first_name);
  v_email text := lower(btrim(p_email));
  v_guest_id uuid;
begin
  -- Compared as text, then cast: an unknown value is a 22023 error, not a cast failure.
  if p_source is null or p_source not in ('web_sign_up', 'app_sign_up') then
    raise exception 'Sign-up source % is not allowed', coalesce(p_source, 'null')
      using errcode = '22023', hint = 'Use web_sign_up or app_sign_up.';
  end if;

  if v_first_name is null
    or length(v_first_name) not between 1 and 60
    or v_first_name ~ '[[:cntrl:]]'
  then
    raise exception 'First name must be 1 to 60 characters'
      using errcode = '22023', hint = 'Use letters, spaces and punctuation, no line breaks.';
  end if;

  -- The same rule as guests.email, checked here so the answer is a clear 22023.
  if v_email is null
    or length(v_email) > 254
    or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    or v_email ~ '[[:cntrl:]]'
  then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;

  if (p_birthday_month is null) <> (p_birthday_day is null) then
    raise exception 'A birthday needs both a month and a day' using errcode = '22023';
  end if;
  if p_birthday_month is not null and (
    p_birthday_month not between 1 and 12
    or p_birthday_day not between 1 and case
      when p_birthday_month = 2 then 29
      when p_birthday_month in (4, 6, 9, 11) then 30
      else 31
    end
  ) then
    raise exception 'That day is not in that month' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.legal_versions v where v.version = p_terms_version and v.document = 'terms'
  ) then
    raise exception 'Unknown terms version: %', coalesce(p_terms_version, 'null')
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.legal_versions v
    where v.version = p_privacy_version and v.document = 'privacy'
  ) then
    raise exception 'Unknown privacy notice version: %', coalesce(p_privacy_version, 'null')
      using errcode = '22023';
  end if;

  -- guests.user_id is unique, so two calls at once create one row; the second updates it.
  insert into public.guests (user_id, first_name, phone_e164, email, birthday_month, birthday_day)
  values (v_user_id, v_first_name, v_phone, v_email, p_birthday_month, p_birthday_day)
  on conflict (user_id) do update
    set first_name = excluded.first_name,
        email = excluded.email,
        -- A birthday left out keeps the one already saved.
        birthday_month = coalesce(excluded.birthday_month, public.guests.birthday_month),
        birthday_day = case
          when excluded.birthday_month is null then public.guests.birthday_day
          else excluded.birthday_day
        end,
        birthday_year = case
          when excluded.birthday_month is null then public.guests.birthday_year
          else null
        end
  returning id into v_guest_id;

  insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
  values (v_guest_id, p_terms_version, p_privacy_version, p_source::public.legal_acceptance_source);

  return v_guest_id;
end;
$$;

comment on function public.complete_sign_up(text, text, text, text, text, integer, integer) is
  'Saves the caller''s sign-up details (first name, required email, optional birthday month and day) and records the terms and privacy notice versions they accepted. Creates the guest from the confirmed phone number when there is none; an existing guest is updated. Needs a non-anonymous account with a confirmed phone. Sources: web_sign_up, app_sign_up.';

-- ---------------------------------------------------------------------------------------------
-- claim_welcome
-- ---------------------------------------------------------------------------------------------

-- Results (CLAIM_WELCOME_RESULTS in packages/shared):
--   claimed                     a new reward was issued: reward_id
--   already_claimed             this account already has this restaurant's welcome gift: reward_id
--   claimed_on_another_account  another account with the same phone number has it
--   no_offer                    the restaurant has no welcome gift right now
--   unavailable                 no live restaurant at that address
--   sign_up_needed              the caller has no email or has not accepted the terms yet
create function public.claim_welcome(
  p_slug text,
  p_source text,
  p_promo_wording_versions text[] default null,
  p_qr_code text default null
)
returns table (result text, reward_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_phone text := private.confirmed_phone(v_user_id);
  v_guest_id uuid;
  v_restaurant_id uuid;
  v_offer public.offers;
  v_qr_code text := private.normalize_qr_code(p_qr_code);
  v_existing_reward_id uuid;
  v_existing_guest_id uuid;
  v_wordings public.consent_wordings[];
  v_wording public.consent_wordings;
  v_reward_id uuid;
  v_issued_at timestamptz := now();
  v_attempt int := 0;
begin
  if p_source is null or p_source not in ('web_claim', 'app_claim') then
    raise exception 'Claim source % is not allowed', coalesce(p_source, 'null')
      using errcode = '22023', hint = 'Use web_claim or app_claim.';
  end if;

  -- The offers box: the wording of each channel it covers. Checked before anything is written.
  if cardinality(p_promo_wording_versions) > 0 then
    select array_agg(w order by w.channel) into v_wordings
    from public.consent_wordings w
    where w.version = any (p_promo_wording_versions);
    if coalesce(cardinality(v_wordings), 0) <> cardinality(p_promo_wording_versions)
      or (select count(distinct w.channel) from unnest(v_wordings) w) <> cardinality(v_wordings)
      or exists (select 1 from unnest(v_wordings) w where w.channel not in ('sms', 'email'))
    then
      raise exception 'The offers box takes one known text or email wording per channel'
        using errcode = '22023';
    end if;
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  if v_guest_id is null or not private.is_signed_up(v_guest_id) then
    return query select 'sign_up_needed'::text, null::uuid;
    return;
  end if;

  select r.id into v_restaurant_id
  from public.restaurants r
  where r.slug = lower(p_slug) and r.status = 'live';
  if v_restaurant_id is null then
    return query select 'unavailable'::text, null::uuid;
    return;
  end if;

  -- One claim at a time per phone number and restaurant, so two at once issue one reward.
  perform pg_advisory_xact_lock(hashtextextended('claim_welcome:' || v_restaurant_id || ':' || v_phone, 0));

  -- One welcome gift per phone number per restaurant, whatever became of it.
  select r.id, r.guest_id into v_existing_reward_id, v_existing_guest_id
  from public.rewards r
  join public.offers o on o.id = r.offer_id and o.restaurant_id = r.restaurant_id
  join public.guests g on g.id = r.guest_id
  where r.restaurant_id = v_restaurant_id
    and o.kind = 'welcome'
    and g.phone_e164 = v_phone
  order by (r.guest_id = v_guest_id) desc, r.issued_at desc
  limit 1;

  if v_existing_reward_id is not null and v_existing_guest_id <> v_guest_id then
    return query select 'claimed_on_another_account'::text, null::uuid;
    return;
  end if;

  if v_existing_reward_id is null then
    select o.* into v_offer
    from public.offers o
    where o.restaurant_id = v_restaurant_id
      and o.kind = 'welcome'
      and o.active
      and (o.starts_at is null or o.starts_at <= now())
      and (o.ends_at is null or o.ends_at > now());
    if v_offer.id is null then
      return query select 'no_offer'::text, null::uuid;
      return;
    end if;
  end if;

  -- The QR code counts only when it is this restaurant's.
  if v_qr_code is not null and not exists (
    select 1 from public.qr_codes q where q.code = v_qr_code and q.restaurant_id = v_restaurant_id
  ) then
    v_qr_code := null;
  end if;

  insert into public.guest_restaurants (guest_id, restaurant_id, source_qr_code)
  values (v_guest_id, v_restaurant_id, v_qr_code)
  on conflict (guest_id, restaurant_id) do nothing;

  -- A ticked box is recorded every time it is ticked. An unticked box records nothing, so it
  -- never takes back a choice made before.
  if v_wordings is not null then
    foreach v_wording in array v_wordings loop
      insert into public.consents (
        guest_id, restaurant_id, channel, granted, wording_version, wording_text_hash, source
      ) values (
        v_guest_id, v_restaurant_id, v_wording.channel, true, v_wording.version,
        v_wording.body_sha256, p_source::public.consent_source
      );
    end loop;
  end if;

  if v_existing_reward_id is not null then
    return query select 'already_claimed'::text, v_existing_reward_id;
    return;
  end if;

  -- A code unique among the restaurant's active rewards. A clash is rare (30^6 codes), so a few
  -- tries are plenty.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.rewards (
        offer_id, guest_id, restaurant_id, code, status, issued_at, expires_at, rules_snapshot
      ) values (
        v_offer.id, v_guest_id, v_restaurant_id, private.random_code(6), 'active', v_issued_at,
        v_issued_at + make_interval(hours => 24 * v_offer.expiry_days),
        -- RewardRules in packages/shared, as rewardRulesFromOffer() builds it.
        jsonb_build_object(
          'kind', v_offer.kind,
          'minSpendCents', v_offer.min_spend_cents,
          'dineInOnly', v_offer.dine_in_only,
          'validDays', to_jsonb(v_offer.valid_days),
          'validTime', case
            when v_offer.valid_start_time is null then null
            else jsonb_build_object(
              'start', left(v_offer.valid_start_time::text, 5),
              'end', left(v_offer.valid_end_time::text, 5)
            )
          end,
          'expiryDays', v_offer.expiry_days
        )
      )
      returning id into v_reward_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;

  -- The welcome message, when the restaurant's welcome automation is on. Sending (W8) checks
  -- consent, quiet hours and the channel; until then it waits here as scheduled.
  insert into public.messages (guest_id, restaurant_id, automation_id, template_key, payload, dedupe_key)
  select v_guest_id, v_restaurant_id, a.id, 'welcome', jsonb_build_object('reward_id', v_reward_id),
    'welcome:' || v_reward_id
  from public.automations a
  where a.restaurant_id = v_restaurant_id and a.kind = 'welcome' and a.enabled
  on conflict (dedupe_key) do nothing;

  return query select 'claimed'::text, v_reward_id;
end;
$$;

comment on function public.claim_welcome(text, text, text[], text) is
  'Claims the welcome gift of the live restaurant at p_slug for the caller: once per phone number per restaurant. Answers (result, reward_id); result is claimed, already_claimed, claimed_on_another_account, no_offer, unavailable or sign_up_needed. p_promo_wording_versions: the wordings of the ticked offers box, one per channel (sms, email); null or empty when unticked. Sources: web_claim, app_claim.';

-- ---------------------------------------------------------------------------------------------
-- get_my_rewards
-- ---------------------------------------------------------------------------------------------

create function public.get_my_rewards()
returns table (
  id uuid,
  code text,
  status public.reward_status,
  issued_at timestamptz,
  expires_at timestamptz,
  redeemed_at timestamptz,
  rules_snapshot jsonb,
  title text,
  reward_description text,
  restaurant_slug text,
  restaurant_name text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  first_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select rw.id, rw.code, rw.status, rw.issued_at, rw.expires_at, rw.redeemed_at,
    rw.rules_snapshot, o.title, o.reward_description, r.slug, r.name, r.logo_path, r.theme,
    r.page_theme, g.first_name
  from public.guests g
  join public.rewards rw on rw.guest_id = g.id
  join public.offers o on o.id = rw.offer_id and o.restaurant_id = rw.restaurant_id
  join public.restaurants r on r.id = rw.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by (rw.status = 'active' and rw.expires_at > now()) desc, rw.issued_at desc
$$;

comment on function public.get_my_rewards() is
  'The signed-in diner''s rewards at live and paused restaurants, with the offer and the restaurant''s name and colors. Usable ones first, then newest first. Empty without a guest profile.';

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.legal_versions enable row level security;
alter table public.legal_acceptances enable row level security;

-- legal_versions: server only, like consent_wordings. Clients carry the versions in
-- @tekmadev/abar-shared and send them; complete_sign_up() checks them here.
grant select on public.legal_versions to service_role;

-- legal_acceptances: the guest reads their own; only complete_sign_up() writes.
grant select on public.legal_acceptances to authenticated;

create policy "guests read their own legal acceptances"
  on public.legal_acceptances for select to authenticated
  using ((select private.is_guest(guest_id)));

revoke all on function private.confirmed_phone(uuid) from public;
revoke all on function private.is_signed_up(uuid) from public;
revoke all on function public.complete_sign_up(text, text, text, text, text, integer, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.claim_welcome(text, text, text[], text)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_rewards() from public, anon, authenticated, service_role;

grant execute on function public.complete_sign_up(text, text, text, text, text, integer, integer)
  to authenticated;
grant execute on function public.claim_welcome(text, text, text[], text) to authenticated;
grant execute on function public.get_my_rewards() to authenticated;
