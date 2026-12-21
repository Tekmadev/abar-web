-- One switch for a feature, for every restaurant at once. The menu chat is the first: the website,
-- the app and the menu-chat Edge Function all follow it. See docs/DATA_MODEL.md, "Feature switches".
--
-- * private.feature_switches: a feature with a row here is on or off for everyone. A feature
--   without one is on, as before. Changed with one line of SQL (docs/RUNBOOK.md, "Menu chat").
-- * private.has_feature() also asks the switch, so begin_menu_chat() refuses every question while
--   the chat is off, whoever sends it.
-- * get_restaurant_profile(slug) gains menu_chat, so a page or the app shows "Ask about the menu"
--   only while a question can be answered. Its row type changes, so it is dropped and created
--   again with the same privileges. App builds already installed ignore a column they do not know.
-- * The chat starts on: Shajeed switched it on for the website on 2026-12-20, after its evals.

-- ---------------------------------------------------------------------------------------------
-- private.feature_switches
-- ---------------------------------------------------------------------------------------------

create table private.feature_switches (
  feature text primary key check (feature = any (private.features())),
  enabled boolean not null,
  changed_at timestamptz not null default now()
);

comment on table private.feature_switches is
  'A feature switched on or off for every restaurant. A feature without a row is on.';

alter table private.feature_switches enable row level security;
revoke all on private.feature_switches from public, anon, authenticated, service_role;

insert into private.feature_switches (feature, enabled) values ('ai_menu_chat', true);

-- ---------------------------------------------------------------------------------------------
-- private.has_feature
-- ---------------------------------------------------------------------------------------------

-- Every plan has every feature for now (features.ts in packages/shared says the same). It reads
-- the switches as its owner: nobody else may read that table.
create or replace function private.has_feature(p_restaurant_id uuid, p_feature text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_feature is null or not (p_feature = any (private.features())) then
    raise exception 'Unknown feature: %', coalesce(p_feature, 'null') using errcode = '22023';
  end if;
  return p_restaurant_id is not null and coalesce(
    (select s.enabled from private.feature_switches s where s.feature = p_feature), true
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- get_restaurant_profile
-- ---------------------------------------------------------------------------------------------

drop function public.get_restaurant_profile(text);

create function public.get_restaurant_profile(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  status public.restaurant_status,
  cuisine text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  hours jsonb,
  timezone text,
  city text,
  region text,
  ordering_mode public.ordering_mode,
  external_order_url text,
  google_review_url text,
  currency text,
  welcome_offer jsonb,
  menu_chat boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id, r.slug, r.name, r.status, r.cuisine, r.logo_path, r.theme, r.page_theme, r.hours,
    r.timezone, r.city, r.region, r.ordering_mode, r.external_order_url, r.google_review_url,
    r.currency,
    (
      select jsonb_build_object(
        'id', o.id,
        'title', o.title,
        'reward_description', o.reward_description,
        'min_spend_cents', o.min_spend_cents,
        'dine_in_only', o.dine_in_only,
        'valid_days', o.valid_days,
        'valid_start_time', o.valid_start_time,
        'valid_end_time', o.valid_end_time,
        'expiry_days', o.expiry_days
      )
      from public.offers o
      where o.restaurant_id = r.id
        and o.kind = 'welcome'
        and o.active
        and (o.starts_at is null or o.starts_at <= now())
        and (o.ends_at is null or o.ends_at > now())
    ) as welcome_offer,
    r.status = 'live' and private.has_feature(r.id, 'ai_menu_chat') as menu_chat
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

comment on function public.get_restaurant_profile(text) is
  'Public profile of a live or paused restaurant (members also see drafts). Empty when not visible. '
  'menu_chat: whether guests may ask about its menu now.';

-- ---------------------------------------------------------------------------------------------
-- Privileges: as before
-- ---------------------------------------------------------------------------------------------

revoke all on function public.get_restaurant_profile(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_restaurant_profile(text) to anon, authenticated, service_role;
