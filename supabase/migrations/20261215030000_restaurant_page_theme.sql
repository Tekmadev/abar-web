-- Restaurant page colors: a restaurant's whole page may take its brand, not only its header,
-- buttons and reward card (Shajeed, 2026-12-14; design brief 5.3). See docs/DATA_MODEL.md,
-- "Restaurant page colors".
--
-- * restaurants.page_theme: the page's colors (PageTheme in packages/shared: scheme, bg, surface,
--   sunken, ink, muted, line, primarySoft), or null for Abar's light page. A column of its own,
--   not a key inside theme: app builds already installed read theme strictly and would refuse
--   the whole profile over a key they do not know.
-- * get_restaurant_profile(slug) and get_my_restaurants() return it next to theme. Their row
--   type changes, so both are dropped and created again, with the same privileges as before.
-- * Members cannot write it yet (no column grant): server code saves it after checking it with
--   RestaurantAppearance. How owners save it comes with the theme picker in W2 (Q51).

-- ---------------------------------------------------------------------------------------------
-- restaurants.page_theme
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants
  add column page_theme jsonb check (jsonb_typeof(page_theme) = 'object');

comment on column public.restaurants.page_theme is
  'The colors of the restaurant''s whole page (PageTheme in packages/shared), or null for Abar''s light page.';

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
  welcome_offer jsonb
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
    ) as welcome_offer
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

comment on function public.get_restaurant_profile(text) is
  'Public profile of a live or paused restaurant (members also see drafts). Empty when not visible.';

-- ---------------------------------------------------------------------------------------------
-- get_my_restaurants
-- ---------------------------------------------------------------------------------------------

drop function public.get_my_restaurants();

-- Only a diner with a guest profile has restaurants; an anonymous session gets no rows.
create function public.get_my_restaurants()
returns table (
  slug text,
  name text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  status public.restaurant_status,
  visit_count integer,
  last_visit_at timestamptz,
  points_balance integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.slug, r.name, r.logo_path, r.theme, r.page_theme, r.status, gr.visit_count,
    gr.last_visit_at, gr.points_balance
  from public.guests g
  join public.guest_restaurants gr on gr.guest_id = g.id
  join public.restaurants r on r.id = gr.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by gr.last_visit_at desc nulls last, gr.first_seen_at desc, r.name
$$;

comment on function public.get_my_restaurants() is
  'The signed-in diner''s restaurants for Home, newest visit first. Empty without a guest profile.';

-- ---------------------------------------------------------------------------------------------
-- Privileges: as before
-- ---------------------------------------------------------------------------------------------

revoke all on function public.get_restaurant_profile(text)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_restaurants() from public, anon, authenticated, service_role;

grant execute on function public.get_restaurant_profile(text) to anon, authenticated, service_role;
grant execute on function public.get_my_restaurants() to authenticated;
