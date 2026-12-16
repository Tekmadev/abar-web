-- The app's rewards wallet (M5) shows rewards offline: a minimum spend in the restaurant's
-- currency, and expiry and used dates in its time zone. get_my_rewards() now also returns the
-- restaurant's currency and timezone, named as get_restaurant_profile() names them. The other
-- columns are unchanged, so a client that ignores the new ones keeps working.
--
-- A function's columns cannot change in place, so it is dropped and created again, with the
-- same privileges.

drop function public.get_my_rewards();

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
  first_name text,
  currency text,
  timezone text
)
language sql
stable
security definer
set search_path = ''
as $$
  select rw.id, rw.code, rw.status, rw.issued_at, rw.expires_at, rw.redeemed_at,
    rw.rules_snapshot, o.title, o.reward_description, r.slug, r.name, r.logo_path, r.theme,
    r.page_theme, g.first_name, r.currency, r.timezone
  from public.guests g
  join public.rewards rw on rw.guest_id = g.id
  join public.offers o on o.id = rw.offer_id and o.restaurant_id = rw.restaurant_id
  join public.restaurants r on r.id = rw.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by (rw.status = 'active' and rw.expires_at > now()) desc, rw.issued_at desc
$$;

comment on function public.get_my_rewards() is
  'The signed-in diner''s rewards at live and paused restaurants, with the offer and the restaurant''s name, colors, currency and time zone. Usable ones first, then newest first. Empty without a guest profile.';

revoke all on function public.get_my_rewards() from public, anon, authenticated, service_role;
grant execute on function public.get_my_rewards() to authenticated;
