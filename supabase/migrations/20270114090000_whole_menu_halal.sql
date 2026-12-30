-- "Our whole menu is halal" (Shajeed, 2026-12-30): one switch in a restaurant's settings, shown to
-- guests as a badge at the top of its page and used by the menu chat. See docs/DATA_MODEL.md, "A
-- halal restaurant".
--
-- * It is the restaurant's word, and it always names who certified the food. Canada's Food and Drug
--   Regulations (B.01.050) let nobody use the word "halal" for a food, in advertising too, without
--   the name of the person or body that certified it (OPEN_QUESTIONS 141). So there is no separate
--   on and off: the name is the switch.
-- * It says nothing about a dish's allergens or other diets, which stay the owner's to confirm.

alter table public.restaurants add column halal_certified_by text
  constraint restaurants_halal_certifier_is_a_name check (
    length(halal_certified_by) between 2 and 80
    and halal_certified_by = btrim(halal_certified_by)
    and halal_certified_by !~ '[[:cntrl:]]'
  );

comment on column public.restaurants.halal_certified_by is
  'Who certified the food of a restaurant that says its whole menu is halal. Null: it does not say so. Written by save_halal() only.';

-- ---------------------------------------------------------------------------------------------
-- Dishes to look at first
-- ---------------------------------------------------------------------------------------------

-- Whether a text names pork or alcohol. "Root beer" and "wine vinegar" are neither. It only asks an
-- owner to look: "turkey bacon" is found too, and may well be halal.
create function private.names_pork_or_alcohol(p_text text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    coalesce(p_text, ''),
    '\m(root|ginger) beers?\M|\mwine vinegar\M|\m(non[- ]?alcoholic|alcohol[- ]free) \w+',
    ' ', 'gi'
  ) ~* (
    '\m(pork|ham|bacon|lard|lardons?|prosciutto|pancetta|guanciale|pepperoni|salami|chorizo|'
    || 'mortadella|porc|jambon|'
    || 'beers?|wines?|vin|bi[eè]re|vodka|whisk(e?)y|rum|gin|tequila|bourbon|brandy|cognac|liqueur|'
    || 'champagne|prosecco|sake|mirin|vermouth|amaretto)\M'
  )
$$;

-- The dishes guests see that name one, or that the kitchen says to ask about, ten at most.
create function private.halal_dishes_to_check(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(d.name order by d.name), '[]'::jsonb)
  from (
    select distinct i.name
    from public.menu_items i
    join public.menu_sections s on s.id = i.section_id
    join public.menus m on m.id = s.menu_id
    where i.restaurant_id = p_restaurant_id
      and m.status = 'published'
      and (
        private.names_pork_or_alcohol(i.name || ' ' || coalesce(i.description, ''))
        or exists (
          select 1 from public.item_tags t
          where t.item_id = i.id and t.tag_code = 'halal' and t.status = 'ask_staff'
        )
      )
    order by i.name
    limit 10
  ) d
$$;

comment on function private.halal_dishes_to_check(uuid) is
  'Names of dishes on the live menus that name pork or alcohol, or are marked to ask about halal: for the owner to look at, never shown to guests.';

-- ---------------------------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------------------------

-- As before, with `halal`.
create or replace function private.settings_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.status,
    'timezone', r.timezone,
    'server_time', now(),
    'can_take_orders', private.region_takes_orders(r.region),
    'takes_orders', r.ordering_mode <> 'loyalty_only',
    'order_url', r.external_order_url,
    'halal', jsonb_build_object(
      'certified_by', r.halal_certified_by,
      'dishes_to_check', private.halal_dishes_to_check(r.id)
    ),
    'order_any_time', (
      select t.order_any_time from private.test_restaurants t where t.restaurant_id = r.id
    ),
    'screens', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', d.id, 'label', d.label, 'paired_at', d.created_at, 'last_seen_at', d.last_seen_at
        ) order by d.created_at, d.id
      )
      from public.devices d
      where d.restaurant_id = r.id and d.revoked_at is null and d.auth_user_id is not null
    ), '[]'::jsonb),
    -- What deleting it would take from its guests.
    'guests', (select count(*) from public.guest_restaurants gr where gr.restaurant_id = r.id),
    'waiting_rewards', (
      select count(*) from public.rewards w
      where w.restaurant_id = r.id and w.status = 'active' and w.expires_at > now()
    )
  )
  from public.restaurants r
  where r.id = p_restaurant_id
$$;

-- Says that the whole menu is halal, by naming who certified it, or takes that back (null). The
-- log keeps who said it, when and with which name.
create function public.save_halal(p_restaurant_id uuid, p_certified_by text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- One line: a name copied from a certificate may bring line breaks.
  v_name text := btrim(regexp_replace(p_certified_by, '[[:space:][:cntrl:]]+', ' ', 'g'));
  v_was text;
begin
  perform private.require_member(p_restaurant_id);
  if length(v_name) > 80 then
    raise exception 'The name of the certifier is too long' using errcode = '22023';
  end if;
  if length(v_name) < 2 then
    return private.settings_refusal('needs_certifier');
  end if;

  select r.halal_certified_by into v_was
  from public.restaurants r where r.id = p_restaurant_id for update;
  if v_was is distinct from v_name then
    update public.restaurants r set halal_certified_by = v_name where r.id = p_restaurant_id;
    perform private.audit(
      p_restaurant_id, 'restaurant.halal_changed', 'restaurants', p_restaurant_id,
      jsonb_build_object('certified_by', v_name)
    );
  end if;
  return private.settings_saved(p_restaurant_id);
end;
$$;

comment on function public.save_halal(uuid, text) is
  'Says that a restaurant''s whole menu is halal, with who certified it, or takes that back (null). For its members.';

-- ---------------------------------------------------------------------------------------------
-- What guests are told
-- ---------------------------------------------------------------------------------------------

-- As before, with `halal_certified_by`. A new column in the answer, so the function is made anew.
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
  menu_chat boolean,
  halal_certified_by text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id, r.slug, r.name, r.status, r.cuisine, r.logo_path, r.theme, r.page_theme,
    case when private.order_any_time(r.id) then '[]'::jsonb else r.hours end,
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
    r.status = 'live' and private.has_feature(r.id, 'ai_menu_chat') as menu_chat,
    r.halal_certified_by
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

comment on function public.get_restaurant_profile(text) is
  'Public profile of a live or paused restaurant (members also see drafts). Empty when not visible. '
  'menu_chat: whether guests may ask about its menu now. '
  'halal_certified_by: who certified the food where the whole menu is halal, as the restaurant says.';

-- As before, with `halal_certified_by`, which the menu chat answers from.
create or replace function public.get_published_menu(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'restaurant_id', r.id,
    'currency', r.currency,
    'timezone', r.timezone,
    'halal_certified_by', r.halal_certified_by,
    'menus', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'version', m.version,
          'published_at', m.published_at,
          'sections', case
            when private.order_any_time(r.id)
              then private.without_times(private.menu_sections_json(m.id))
            else private.menu_sections_json(m.id)
          end
        ) order by m.position, m.name
      )
      from public.menus m
      where m.restaurant_id = r.id and m.status = 'published'
    ), '[]'::jsonb)
  )
  from public.restaurants r
  where r.slug = lower(p_slug)
    and private.is_visible_restaurant(r.id, r.status)
$$;

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.names_pork_or_alcohol(text)
  from public, anon, authenticated, service_role;
revoke all on function private.halal_dishes_to_check(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.save_halal(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.save_halal(uuid, text) to authenticated;

revoke all on function public.get_restaurant_profile(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_restaurant_profile(text) to anon, authenticated, service_role;
