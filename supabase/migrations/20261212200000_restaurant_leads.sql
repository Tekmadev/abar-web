-- Restaurant pre-sign-up: restaurants that leave their details on the opening-soon page, so Abar
-- can later email them an invitation into onboarding (docs/DATA_MODEL.md, "Restaurant leads").
--
-- Leads are real personal data. The form that writes here runs only where ABAR_LEAD_FORM is on
-- (Vercel production), against the one hosted project (docs/OPEN_QUESTIONS.md, Q45).
--
-- Security model:
-- * No client access at all: row level security is on with no policies, and anon and
--   authenticated have no privileges on either table or function.
-- * Server code (the service role) writes only through submit_restaurant_lead() and
--   mark_restaurant_lead_notified(), and keeps a free-plan project awake with lead_keep_alive().
--   All three run with the caller's rights, and the service role holds only the column
--   privileges they need. It cannot read names, emails or phone numbers back, change a lead or
--   delete one. Reading, correcting and deleting leads is an admin task (docs/RUNBOOK.md).
-- * Express consent proof (CASL): the version and SHA-256 of the exact invitation wording the
--   form showed, the page, and the time. The optional news and offers consent is a separate
--   purpose with its own wording, recorded only when the person ticked it.
-- * The versions of the terms of use and the privacy notice the person accepted with the
--   form's required box. The server sets them from LEGAL_VERSIONS (packages/shared/src/legal.ts),
--   never from what the browser sends.
-- * Where a lead came from and on what (campaign tags, the referring site, the kind of device,
--   the browser's language), when the server can tell. Never anything the person typed; a value
--   that does not fit its pattern is dropped by the server, and refused here.

-- ---------------------------------------------------------------------------------------------
-- restaurant_leads
-- ---------------------------------------------------------------------------------------------

create table public.restaurant_leads (
  id uuid primary key default gen_random_uuid(),
  -- Text values are stored trimmed. Limits mirror RestaurantLeadInput in
  -- packages/shared/src/schemas/leads.ts.
  restaurant_name text not null
    check (restaurant_name = btrim(restaurant_name) and length(restaurant_name) between 1 and 120),
  contact_name text not null
    check (contact_name = btrim(contact_name) and length(contact_name) between 1 and 120),
  -- Unique without regard to case (restaurant_leads_email_key).
  email text not null check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (private.is_e164(phone)),
  city text check (city = btrim(city) and length(city) between 1 and 80),
  locale text not null default 'en' check (locale in ('en', 'fr')),
  -- The page the form was on: a path only, never a query string or fragment.
  source_path text not null
    check (length(source_path) between 1 and 200 and source_path ~ '^/[^?#\s]*$'),
  -- Proof of express consent to the invitation email: the wording version and the SHA-256 (hex)
  -- of the exact text shown above the send button.
  invite_wording_version text not null check (length(invite_wording_version) between 1 and 40),
  invite_wording_hash text not null check (invite_wording_hash ~ '^[0-9a-f]{64}$'),
  -- News and offers are a separate, optional purpose (an unticked box). Its wording is recorded
  -- exactly when the box was ticked.
  news_opt_in boolean not null default false,
  news_wording_version text check (length(news_wording_version) between 1 and 40),
  news_wording_hash text check (news_wording_hash ~ '^[0-9a-f]{64}$'),
  -- The versions of the terms of use and the privacy notice accepted with the required box, in
  -- the form LEGAL_VERSIONS uses (packages/shared/src/legal.ts): the page, a year and a month,
  -- such as terms-2026-12 and privacy-2026-12. Swapped or made-up values are refused.
  terms_version text not null check (terms_version ~ '^terms-[0-9]{4}-(0[1-9]|1[0-2])$'),
  privacy_version text not null check (privacy_version ~ '^privacy-[0-9]{4}-(0[1-9]|1[0-2])$'),
  -- Where the lead came from, filled in by the server when it can tell (apps/web/lib/leads/
  -- attribution.ts), all optional. The campaign tags of the page's address (utm_*), lowercased,
  -- with no space at either end.
  utm_source text check (utm_source ~ '^[a-z0-9._~+-]([a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$'),
  utm_medium text check (utm_medium ~ '^[a-z0-9._~+-]([a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$'),
  utm_campaign text check (utm_campaign ~ '^[a-z0-9._~+-]([a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$'),
  utm_term text check (utm_term ~ '^[a-z0-9._~+-]([a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$'),
  utm_content text check (utm_content ~ '^[a-z0-9._~+-]([a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$'),
  -- The host name of the site that sent the person to the page (never its path or query, never
  -- an IP address, never Abar's own site).
  referrer_host text check (
    length(referrer_host) <= 253
    and referrer_host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'
  ),
  -- Read from the browser's User-Agent. iPads that present themselves as Macs count as desktop.
  device_class text check (device_class in ('phone', 'tablet', 'desktop')),
  -- The browser's first language (Accept-Language), lowercased: 'fr' or 'fr-ca'.
  browser_language text check (browser_language ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$'),
  created_at timestamptz not null default clock_timestamp(),
  -- When the Abar team's email about this lead was sent (only when a team address is set).
  notified_at timestamptz,
  -- When the person withdrew consent (set by an admin on request until the email step adds an
  -- unsubscribe link). A withdrawn lead is never emailed.
  withdrawn_at timestamptz,
  constraint restaurant_leads_news_wording_when_opted_in check (
    (news_wording_version is not null) = news_opt_in
    and (news_wording_hash is not null) = news_opt_in
  )
);

comment on table public.restaurant_leads is
  'Restaurants that pre-signed up on the opening-soon page, with proof of consent. Personal data: no client access; written only through submit_restaurant_lead().';

create unique index restaurant_leads_email_key on public.restaurant_leads (lower(email));
create index restaurant_leads_created_idx on public.restaurant_leads (created_at);

-- ---------------------------------------------------------------------------------------------
-- lead_submission_attempts
-- ---------------------------------------------------------------------------------------------

create table public.lead_submission_attempts (
  id bigint generated always as identity primary key,
  -- HMAC-SHA256 (hex) of the visitor's IP address (IPv6: its /64 prefix) with a server-only
  -- secret. The address itself is never stored.
  ip_hmac text not null check (ip_hmac ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.lead_submission_attempts is
  'Rate limit for the lead form: one row per accepted attempt, kept two days. No client access.';

create index lead_submission_attempts_ip_idx
  on public.lead_submission_attempts (ip_hmac, created_at);

-- ---------------------------------------------------------------------------------------------
-- submit_restaurant_lead
-- ---------------------------------------------------------------------------------------------
-- Called by the lead form's server action after it has validated the input with
-- RestaurantLeadInput (which requires the box accepting the terms and the privacy notice).
-- p_terms_version and p_privacy_version are the versions the server holds, so every lead says
-- which terms and notice it accepted. The p_utm_* to p_browser_language arguments say where the
-- lead came from; a duplicate keeps the first lead's. Returns one row:
--   created       the lead was stored; lead_id is its id.
--   duplicate     a lead with this email (in any case) already exists. Nothing changes and
--                 lead_id is null.
--   rate_limited  too many attempts from this IP, or too many in total today. Nothing is stored.
-- The form shows the same thank-you for created and duplicate, so it never reveals whether an
-- email is already known.

create function public.submit_restaurant_lead(
  p_restaurant_name text,
  p_contact_name text,
  p_email text,
  p_locale text,
  p_source_path text,
  p_invite_wording_version text,
  p_invite_wording_hash text,
  p_terms_version text,
  p_privacy_version text,
  p_news_opt_in boolean default false,
  p_news_wording_version text default null,
  p_news_wording_hash text default null,
  p_phone text default null,
  p_city text default null,
  p_ip_hmac text default null,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_utm_term text default null,
  p_utm_content text default null,
  p_referrer_host text default null,
  p_device_class text default null,
  p_browser_language text default null
)
returns table (outcome text, lead_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lead_id uuid;
  v_constraint text;
begin
  -- One submission at a time, so the limits below are exact. The form is low volume.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('abar.submit_restaurant_lead', 0)
  );

  -- 1. Attempts are only needed for the windows below.
  delete from public.lead_submission_attempts where created_at < now() - interval '2 days';

  -- 2. Global caps. The lead cap also covers calls that come without an IP hash.
  if (
    select count(*) from public.lead_submission_attempts
    where created_at > now() - interval '24 hours'
  ) >= 500 or (
    select count(*) from public.restaurant_leads
    where created_at > now() - interval '24 hours'
  ) >= 200 then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  -- 3. Per IP: 5 attempts in 10 minutes, 20 in 24 hours. A refused attempt is not recorded.
  if p_ip_hmac is not null then
    if (
      select count(*) from public.lead_submission_attempts a
      where a.ip_hmac = p_ip_hmac and a.created_at > now() - interval '10 minutes'
    ) >= 5 or (
      select count(*) from public.lead_submission_attempts a
      where a.ip_hmac = p_ip_hmac and a.created_at > now() - interval '24 hours'
    ) >= 20 then
      return query select 'rate_limited'::text, null::uuid;
      return;
    end if;
    insert into public.lead_submission_attempts (ip_hmac) values (p_ip_hmac);
  end if;

  -- 4. Store the lead. The first record for an email stays as it is: a conflict changes nothing.
  -- (A unique violation is caught instead of ON CONFLICT, which would need read access to the
  -- email column.)
  begin
    insert into public.restaurant_leads (
      restaurant_name, contact_name, email, phone, city, locale, source_path,
      invite_wording_version, invite_wording_hash, news_opt_in, news_wording_version,
      news_wording_hash, terms_version, privacy_version, utm_source, utm_medium, utm_campaign,
      utm_term, utm_content, referrer_host, device_class, browser_language
    ) values (
      btrim(p_restaurant_name), btrim(p_contact_name), btrim(p_email),
      nullif(btrim(p_phone), ''), nullif(btrim(p_city), ''), p_locale, p_source_path,
      p_invite_wording_version, p_invite_wording_hash, coalesce(p_news_opt_in, false),
      p_news_wording_version, p_news_wording_hash, p_terms_version, p_privacy_version,
      p_utm_source, p_utm_medium, p_utm_campaign, p_utm_term, p_utm_content, p_referrer_host,
      p_device_class, p_browser_language
    )
    returning id into v_lead_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'restaurant_leads_email_key' then
      raise;
    end if;
    return query select 'duplicate'::text, null::uuid;
    return;
  end;

  return query select 'created'::text, v_lead_id;
end;
$$;

comment on function public.submit_restaurant_lead(
  text, text, text, text, text, text, text, text, text, boolean, text, text, text, text, text,
  text, text, text, text, text, text, text, text
) is
  'Stores a restaurant lead from the opening-soon form, with its consent proof, the versions of the terms and privacy notice it accepted and where it came from, with rate limits. Service role only. Outcome: created, duplicate or rate_limited.';

-- ---------------------------------------------------------------------------------------------
-- mark_restaurant_lead_notified
-- ---------------------------------------------------------------------------------------------
-- Records that the Abar team's email about a lead went out. Only the first call counts.

create function public.mark_restaurant_lead_notified(p_lead_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.restaurant_leads
  set notified_at = now()
  where id = p_lead_id and notified_at is null;
$$;

comment on function public.mark_restaurant_lead_notified(uuid) is
  'Sets notified_at on a lead once (later calls change nothing). Service role only.';

-- ---------------------------------------------------------------------------------------------
-- lead_keep_alive
-- ---------------------------------------------------------------------------------------------
-- A free Supabase project pauses after about a week without activity, and then refuses every
-- call until someone resumes it in the dashboard. A daily Vercel cron job
-- (apps/web/app/api/cron/keep-alive) calls this through PostgREST so the project sees a real
-- query each day. Supabase does not promise that this prevents pausing; the other safeguards are
-- in docs/RUNBOOK.md. Returns only a count, never a lead.

create function public.lead_keep_alive()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.restaurant_leads
  where created_at > now() - interval '24 hours';
$$;

comment on function public.lead_keep_alive() is
  'Daily keep-alive for the lead form: the number of leads created in the last 24 hours. Service role only.';

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.restaurant_leads enable row level security;
alter table public.lead_submission_attempts enable row level security;

-- No policies: no client role may read or write a row. The service role bypasses row level
-- security, so its table privileges are cut down to what the two functions need.
revoke all on public.restaurant_leads from public, anon, authenticated, service_role;
revoke all on public.lead_submission_attempts from public, anon, authenticated, service_role;
revoke all on sequence public.lead_submission_attempts_id_seq
  from public, anon, authenticated, service_role;

grant select (id, created_at, notified_at) on public.restaurant_leads to service_role;
grant insert (
  restaurant_name, contact_name, email, phone, city, locale, source_path, invite_wording_version,
  invite_wording_hash, news_opt_in, news_wording_version, news_wording_hash, terms_version,
  privacy_version, utm_source, utm_medium, utm_campaign, utm_term, utm_content, referrer_host,
  device_class, browser_language
) on public.restaurant_leads to service_role;
grant update (notified_at) on public.restaurant_leads to service_role;

grant select (ip_hmac, created_at), insert (ip_hmac), delete
  on public.lead_submission_attempts to service_role;

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function public.submit_restaurant_lead(
  text, text, text, text, text, text, text, text, text, boolean, text, text, text, text, text,
  text, text, text, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.mark_restaurant_lead_notified(uuid) from public, anon, authenticated;
revoke all on function public.lead_keep_alive() from public, anon, authenticated;

grant execute on function public.submit_restaurant_lead(
  text, text, text, text, text, text, text, text, text, boolean, text, text, text, text, text,
  text, text, text, text, text, text, text, text
) to service_role;
grant execute on function public.mark_restaurant_lead_notified(uuid) to service_role;
grant execute on function public.lead_keep_alive() to service_role;
