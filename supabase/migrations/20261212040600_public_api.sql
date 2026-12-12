-- W1: what diners can read (build plan section 7.7, "Public").
--
-- Diners never read the tables. These functions return only safe columns of live (or paused)
-- restaurants and their published menus. A restaurant's own members also see it while it is a
-- draft, to preview it.

-- Whether the caller may see this restaurant's public profile and published menus.
create function private.is_visible_restaurant(p_restaurant_id uuid, p_status public.restaurant_status)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_status in ('live', 'paused') or private.is_member(p_restaurant_id)
$$;

-- ---------------------------------------------------------------------------------------------
-- get_restaurant_profile
-- ---------------------------------------------------------------------------------------------

create function public.get_restaurant_profile(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  status public.restaurant_status,
  cuisine text,
  logo_path text,
  theme jsonb,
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
    r.id, r.slug, r.name, r.status, r.cuisine, r.logo_path, r.theme, r.hours, r.timezone,
    r.city, r.region, r.ordering_mode, r.external_order_url, r.google_review_url, r.currency,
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
-- get_published_menu
-- ---------------------------------------------------------------------------------------------
-- The whole published menu in one call: menus, sections, items, variants, modifier groups and
-- options, and confirmed tags only. allergens_unconfirmed tells the diner UI and the AI to say
-- "Ask staff" for an item whose allergen information the restaurant has not confirmed.
-- Shape: PublishedMenu in packages/shared/src/schemas/menu.ts.

create function public.get_published_menu(p_slug text)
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
    'menus', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'version', m.version,
          'published_at', m.published_at,
          'sections', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'name', s.name,
                'description', s.description,
                'availability', (
                  select jsonb_build_object(
                    'name', w.name,
                    'days', to_jsonb(w.days),
                    'start_time', to_char(w.start_time, 'HH24:MI'),
                    'end_time', to_char(w.end_time, 'HH24:MI')
                  )
                  from public.availability_windows w
                  where w.id = s.availability_id
                ),
                'items', coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', i.id,
                      'name', i.name,
                      'description', i.description,
                      'base_price_cents', i.base_price_cents,
                      'photo_path', i.photo_path,
                      'is_available', i.is_available,
                      'sold_out_until', i.sold_out_until,
                      'badges', to_jsonb(i.badges),
                      'extras', i.extras,
                      'variants', coalesce((
                        select jsonb_agg(
                          jsonb_build_object(
                            'id', v.id,
                            'name', v.name,
                            'price_cents', v.price_cents,
                            'is_default', v.is_default
                          ) order by v.position, v.name
                        )
                        from public.item_variants v
                        where v.item_id = i.id
                      ), '[]'::jsonb),
                      'modifier_groups', coalesce((
                        select jsonb_agg(
                          jsonb_build_object(
                            'id', g.id,
                            'name', g.name,
                            'min_select', g.min_select,
                            'max_select', g.max_select,
                            'free_quantity', g.free_quantity,
                            'options', coalesce((
                              select jsonb_agg(
                                jsonb_build_object(
                                  'id', mo.id,
                                  'name', mo.name,
                                  'price_delta_cents', mo.price_delta_cents,
                                  'is_default', mo.is_default,
                                  'is_available', mo.is_available
                                ) order by mo.position, mo.name
                              )
                              from public.modifier_options mo
                              where mo.group_id = g.id
                            ), '[]'::jsonb)
                          ) order by img.position, g.position, g.name
                        )
                        from public.item_modifier_groups img
                        join public.modifier_groups g on g.id = img.group_id
                        where img.item_id = i.id
                      ), '[]'::jsonb),
                      'tags', coalesce((
                        select jsonb_agg(
                          jsonb_build_object('code', t.code, 'kind', t.kind, 'status', it.status)
                          order by t.position
                        )
                        from public.item_tags it
                        join public.tags t on t.code = it.tag_code
                        where it.item_id = i.id and it.confirmed_at is not null
                      ), '[]'::jsonb),
                      'allergens_unconfirmed', exists (
                        select 1
                        from public.item_tags it
                        join public.tags t on t.code = it.tag_code
                        where it.item_id = i.id and t.kind = 'allergen' and it.confirmed_at is null
                      )
                    ) order by i.position, i.name
                  )
                  from public.menu_items i
                  where i.section_id = s.id
                ), '[]'::jsonb)
              ) order by s.position, s.name
            )
            from public.menu_sections s
            where s.menu_id = m.id
          ), '[]'::jsonb)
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

comment on function public.get_published_menu(text) is
  'Published menus of a live or paused restaurant with confirmed tags only. Null when not visible.';

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.is_visible_restaurant(uuid, public.restaurant_status) from public;
revoke all on function public.get_restaurant_profile(text) from public;
revoke all on function public.get_published_menu(text) from public;

grant execute on function public.get_restaurant_profile(text) to anon, authenticated, service_role;
grant execute on function public.get_published_menu(text) to anon, authenticated, service_role;
