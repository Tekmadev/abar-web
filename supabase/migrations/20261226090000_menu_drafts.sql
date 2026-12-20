-- W3: an owner edits a draft of their menu and publishes it (build plan W3, design brief C2).
--
-- * edit_menu(menu) makes the draft of a live menu: a copy whose rows remember what they were copied
--   from (origin_id). create_menu(restaurant, name) starts a new one.
-- * save_menu_section, save_menu_item, save_menu_choice and sort_menu change a draft. Each takes ids
--   the page made, so a retry after a lost answer never adds something twice.
-- * publish_menu(menu, checked) writes the draft into the live menu in one transaction. What was
--   there keeps its id, so a cart, a group's round or a reward that points at a dish still does.
-- * The choices on a dish ("Choose a sauce") have a draft of their own too. Clients no longer write
--   them directly, because that changed the live menu at once.
-- * get_menu_preview(menu) is a draft as a guest will see it, in the shape of get_published_menu().
-- * Whether a dish is available belongs to the live menu (set_dish_availability) and is never
--   changed by publishing.

-- ---------------------------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------------------------

alter table public.menus
  add column draft_of uuid references public.menus (id) on delete set null,
  add constraint menus_only_a_draft_is_of_another check (draft_of is null or status = 'draft');
alter table public.menu_sections
  add column origin_id uuid references public.menu_sections (id) on delete set null;
alter table public.menu_items
  add column origin_id uuid references public.menu_items (id) on delete set null;
alter table public.item_variants
  add column origin_id uuid references public.item_variants (id) on delete set null;
alter table public.modifier_groups
  add column origin_id uuid references public.modifier_groups (id) on delete set null,
  add column draft_menu_id uuid,
  add foreign key (draft_menu_id, restaurant_id)
    references public.menus (id, restaurant_id) on delete cascade;
alter table public.modifier_options
  add column origin_id uuid references public.modifier_options (id) on delete set null;

comment on column public.menus.draft_of is 'The live menu this is the draft of (edit_menu).';
comment on column public.menu_sections.origin_id is 'In a draft: the live section this was copied from.';
comment on column public.menu_items.origin_id is 'In a draft: the live dish this was copied from.';
comment on column public.item_variants.origin_id is 'In a draft: the live size this was copied from.';
comment on column public.modifier_groups.origin_id is
  'In a draft: the live group of choices this was copied from.';
comment on column public.modifier_groups.draft_menu_id is
  'The draft these choices belong to. Null once they are live.';
comment on column public.modifier_options.origin_id is
  'In a draft: the live option this was copied from.';

create unique index menus_one_draft_per_live_menu
  on public.menus (draft_of) where draft_of is not null;
create index menu_sections_origin_idx
  on public.menu_sections (origin_id) where origin_id is not null;
create index menu_items_origin_idx on public.menu_items (origin_id) where origin_id is not null;
create index item_variants_origin_idx
  on public.item_variants (origin_id) where origin_id is not null;
create index modifier_groups_origin_idx
  on public.modifier_groups (origin_id) where origin_id is not null;
create index modifier_groups_draft_idx
  on public.modifier_groups (draft_menu_id) where draft_menu_id is not null;
create index modifier_options_origin_idx
  on public.modifier_options (origin_id) where origin_id is not null;

-- The editor makes the id of a new serving time too, so that trying again never adds it twice.
grant insert (id) on public.availability_windows to authenticated;

-- Choices are written by save_menu_choice and put on a dish by save_menu_item, into a draft.
revoke insert, update, delete on public.modifier_groups from authenticated;
revoke insert, update, delete on public.modifier_options from authenticated;
revoke insert (restaurant_id, name, min_select, max_select, free_quantity, position)
  on public.modifier_groups from authenticated;
revoke update (name, min_select, max_select, free_quantity, position)
  on public.modifier_groups from authenticated;
revoke insert (
  group_id, restaurant_id, name, price_delta_cents, is_default, is_available, position, external_ref
) on public.modifier_options from authenticated;
revoke update (name, price_delta_cents, is_default, is_available, position, external_ref)
  on public.modifier_options from authenticated;
revoke insert, update, delete on public.item_modifier_groups from authenticated;
revoke insert (item_id, group_id, restaurant_id, position)
  on public.item_modifier_groups from authenticated;
revoke update (position) on public.item_modifier_groups from authenticated;

drop policy "members add modifier groups" on public.modifier_groups;
drop policy "members update modifier groups" on public.modifier_groups;
drop policy "members delete modifier groups" on public.modifier_groups;
drop policy "members add modifier options" on public.modifier_options;
drop policy "members update modifier options" on public.modifier_options;
drop policy "members delete modifier options" on public.modifier_options;
drop policy "members add item modifier groups" on public.item_modifier_groups;
drop policy "members update item modifier groups" on public.item_modifier_groups;
drop policy "members delete item modifier groups" on public.item_modifier_groups;

-- ---------------------------------------------------------------------------------------------
-- Opening a draft
-- ---------------------------------------------------------------------------------------------

-- The draft, locked until the transaction ends, so that saving and publishing take turns. No row
-- when there is none: it was published or thrown away on another screen. Someone who does not run
-- the restaurant gets the same answer as for a menu that does not exist.
create function private.open_draft(p_menu_id uuid)
returns public.menus
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus;
begin
  perform private.require_user(false);
  select m.* into v_menu
  from public.menus m
  where m.id = p_menu_id and m.status = 'draft' and private.is_member(m.restaurant_id)
  for update;
  return v_menu;
end;
$$;

create function private.menu_refusal(p_error text, p_details jsonb default '{}')
returns jsonb
language sql
immutable
set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) || p_details $$;

-- The most one menu holds. The editor says so before anyone gets here.
create function private.menu_limits(out sections int, out items int, out choices int, out menus int)
language sql
immutable
set search_path = ''
as $$ select 50, 500, 100, 10 $$;

-- ---------------------------------------------------------------------------------------------
-- What the editor shows
-- ---------------------------------------------------------------------------------------------

create function private.draft_menu_json(p_menu public.menus)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_menu.id,
    'restaurant_id', p_menu.restaurant_id,
    'name', p_menu.name,
    'live_menu_id', p_menu.draft_of,
    'updated_at', p_menu.updated_at,
    'sections', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'description', s.description,
          'availability_id', s.availability_id,
          'items', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', i.id,
                'live_item_id', i.origin_id,
                'name', i.name,
                'description', i.description,
                'base_price_cents', i.base_price_cents,
                'photo_path', i.photo_path,
                'is_available', coalesce(live.is_available, i.is_available),
                'sold_out_until', case
                  when live.id is null then i.sold_out_until else live.sold_out_until
                end,
                'badges', to_jsonb(i.badges),
                'extras', i.extras,
                'needs_review', i.needs_review,
                'ai_confidence', i.ai_confidence,
                'variants', coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', v.id, 'name', v.name, 'price_cents', v.price_cents,
                      'is_default', v.is_default
                    ) order by v.position, v.name
                  )
                  from public.item_variants v
                  where v.item_id = i.id
                ), '[]'::jsonb),
                'choice_ids', coalesce((
                  select jsonb_agg(l.group_id order by l.position, g.name)
                  from public.item_modifier_groups l
                  join public.modifier_groups g on g.id = l.group_id
                  where l.item_id = i.id
                ), '[]'::jsonb),
                'tags', coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      'code', t.code, 'kind', t.kind, 'status', it.status, 'source', it.source,
                      'confirmed', it.confirmed_at is not null
                    ) order by t.position
                  )
                  from public.item_tags it
                  join public.tags t on t.code = it.tag_code
                  where it.item_id = i.id
                ), '[]'::jsonb)
              ) order by i.position, i.name
            )
            from public.menu_items i
            left join public.menu_items live on live.id = i.origin_id
            where i.section_id = s.id
          ), '[]'::jsonb)
        ) order by s.position, s.name
      )
      from public.menu_sections s
      where s.menu_id = p_menu.id
    ), '[]'::jsonb),
    'choices', coalesce((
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
                'id', o.id, 'name', o.name, 'price_delta_cents', o.price_delta_cents,
                'is_default', o.is_default, 'is_available', o.is_available
              ) order by o.position, o.name
            )
            from public.modifier_options o
            where o.group_id = g.id
          ), '[]'::jsonb)
        ) order by g.position, g.name
      )
      from public.modifier_groups g
      where g.draft_menu_id = p_menu.id
        or exists (
          select 1
          from public.item_modifier_groups l
          join public.menu_items i on i.id = l.item_id
          join public.menu_sections s on s.id = i.section_id
          where l.group_id = g.id and s.menu_id = p_menu.id
        )
    ), '[]'::jsonb)
  )
$$;

-- Everything in a draft, with what guests never see: unconfirmed tags and what needs a look. Null
-- when there is no such draft.
create function public.get_draft_menu(p_menu_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.draft_menu_json(m)
  from public.menus m
  where m.id = p_menu_id
    and m.status = 'draft'
    and not private.is_anonymous_session()
    and private.is_member(m.restaurant_id)
$$;

comment on function public.get_draft_menu(uuid) is
  'A draft menu for its owner, unconfirmed tags included. Null when there is no such draft.';

-- The restaurant's menus, each live one with its draft, and the drafts that were never published.
create function public.get_managed_menus(p_restaurant_id uuid)
returns table (
  name text,
  live_menu_id uuid,
  draft_menu_id uuid,
  version integer,
  published_at timestamptz,
  items integer,
  needs_review integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return query
    with pairs as (
      select live.id as live_id, draft.id as draft_id
      from public.menus live
      left join public.menus draft on draft.restaurant_id = live.restaurant_id
        and draft.status = 'draft'
        and (
          draft.draft_of = live.id
          or (draft.draft_of is null and lower(draft.name) = lower(live.name))
        )
      where live.restaurant_id = p_restaurant_id and live.status = 'published'
      union all
      select null, d.id
      from public.menus d
      where d.restaurant_id = p_restaurant_id and d.status = 'draft' and d.draft_of is null
        and not exists (
          select 1 from public.menus live
          where live.restaurant_id = d.restaurant_id and live.status = 'published'
            and lower(live.name) = lower(d.name)
        )
    )
    select shown.name, p.live_id, p.draft_id, live.version, live.published_at,
      counted.items, counted.needs_review
    from pairs p
    join public.menus shown on shown.id = coalesce(p.draft_id, p.live_id)
    left join public.menus live on live.id = p.live_id
    cross join lateral (
      select count(*)::int as items, count(*) filter (where i.needs_review)::int as needs_review
      from public.menu_sections s
      join public.menu_items i on i.section_id = s.id
      where s.menu_id = shown.id
    ) counted
    order by shown.position, shown.name;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What guests see, live or as a preview
-- ---------------------------------------------------------------------------------------------

-- A menu's sections as get_published_menu() shows them: only confirmed tags, and whether an allergen
-- is waiting to be confirmed. In a draft, a dish is as available as it is on the live menu.
create function private.menu_sections_json(p_menu_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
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
              'is_available', coalesce(live.is_available, i.is_available),
              'sold_out_until', case
                when live.id is null then i.sold_out_until else live.sold_out_until
              end,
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
          left join public.menu_items live on live.id = i.origin_id
          where i.section_id = s.id
        ), '[]'::jsonb)
      ) order by s.position, s.name
    )
    from public.menu_sections s
    where s.menu_id = p_menu_id
  ), '[]'::jsonb)
$$;

-- As before, with the sections from the function above.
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
    'menus', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'version', m.version,
          'published_at', m.published_at,
          'sections', private.menu_sections_json(m.id)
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

-- One menu of the caller's restaurant, live or draft, as get_published_menu() would show it. Null
-- when there is no such menu.
create function public.get_menu_preview(p_menu_id uuid)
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
    'menus', jsonb_build_array(jsonb_build_object(
      'id', m.id,
      'name', m.name,
      'version', m.version,
      'published_at', coalesce(m.published_at, m.updated_at),
      'sections', private.menu_sections_json(m.id)
    ))
  )
  from public.menus m
  join public.restaurants r on r.id = m.restaurant_id
  where m.id = p_menu_id
    and m.status <> 'archived'
    and not private.is_anonymous_session()
    and private.is_member(m.restaurant_id)
$$;

-- ---------------------------------------------------------------------------------------------
-- Starting
-- ---------------------------------------------------------------------------------------------

-- A new, empty menu: { ok: true, menu_id }, or { ok: false, error } with 'name_taken' (a live menu
-- or another draft has the name) or 'too_many'. p_menu_id is the page's, so a retry finds it.
create function public.create_menu(p_restaurant_id uuid, p_menu_id uuid, p_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  perform private.require_member(p_restaurant_id);
  if p_menu_id is null then
    raise exception 'p_menu_id is required' using errcode = '22023';
  end if;
  if length(v_name) not between 1 and 60 or v_name ~ '[[:cntrl:]]' then
    raise exception 'A menu''s name has 1 to 60 characters' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('menus:' || p_restaurant_id, 0));

  if exists (
    select 1 from public.menus m
    where m.id = p_menu_id and m.restaurant_id = p_restaurant_id and m.status = 'draft'
  ) then
    return jsonb_build_object('ok', true, 'menu_id', p_menu_id);
  end if;
  if exists (
    select 1 from public.menus m
    where m.restaurant_id = p_restaurant_id and m.status <> 'archived'
      and lower(m.name) = lower(v_name)
  ) then
    return private.menu_refusal('name_taken');
  end if;
  if (
    select count(*) from public.menus m
    where m.restaurant_id = p_restaurant_id and m.status <> 'archived' and m.draft_of is null
  ) >= (private.menu_limits()).menus then
    return private.menu_refusal('too_many');
  end if;

  insert into public.menus (id, restaurant_id, name, position)
  select p_menu_id, p_restaurant_id, v_name, coalesce(max(m.position) + 1, 0)
  from public.menus m
  where m.restaurant_id = p_restaurant_id;
  return jsonb_build_object('ok', true, 'menu_id', p_menu_id);
end;
$$;

-- The draft of a live menu, made when there is none yet: { ok: true, menu_id }, or
-- { ok: false, error: 'not_found' }.
create function public.edit_menu(p_menu_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_live public.menus;
  v_draft_id uuid;
begin
  perform private.require_user(false);
  select m.* into v_live
  from public.menus m
  where m.id = p_menu_id and m.status = 'published' and private.is_member(m.restaurant_id)
  for update;
  if v_live.id is null then
    return private.menu_refusal('not_found');
  end if;

  select m.id into v_draft_id
  from public.menus m
  where m.restaurant_id = v_live.restaurant_id and m.status = 'draft'
    and (m.draft_of = v_live.id or lower(m.name) = lower(v_live.name))
  order by (m.draft_of = v_live.id) desc nulls last
  limit 1;
  if v_draft_id is not null then
    return jsonb_build_object('ok', true, 'menu_id', v_draft_id);
  end if;

  insert into public.menus (restaurant_id, name, position, version, draft_of, source_import_id)
  values (
    v_live.restaurant_id, v_live.name, v_live.position, v_live.version + 1, v_live.id,
    v_live.source_import_id
  )
  returning id into v_draft_id;

  insert into public.menu_sections (
    menu_id, restaurant_id, name, description, position, availability_id, origin_id
  )
  select v_draft_id, s.restaurant_id, s.name, s.description, s.position, s.availability_id, s.id
  from public.menu_sections s
  where s.menu_id = v_live.id;

  insert into public.menu_items (
    section_id, restaurant_id, name, description, base_price_cents, photo_path, position,
    is_available, sold_out_until, badges, extras, ai_confidence, needs_review, external_ref,
    origin_id
  )
  select ds.id, i.restaurant_id, i.name, i.description, i.base_price_cents, i.photo_path,
    i.position, i.is_available, i.sold_out_until, i.badges, i.extras, i.ai_confidence,
    i.needs_review, i.external_ref, i.id
  from public.menu_sections ds
  join public.menu_items i on i.section_id = ds.origin_id
  where ds.menu_id = v_draft_id;

  insert into public.item_variants (
    item_id, restaurant_id, name, price_cents, position, is_default, origin_id
  )
  select di.id, v.restaurant_id, v.name, v.price_cents, v.position, v.is_default, v.id
  from public.menu_sections ds
  join public.menu_items di on di.section_id = ds.id
  join public.item_variants v on v.item_id = di.origin_id
  where ds.menu_id = v_draft_id;

  insert into public.item_tags (
    item_id, tag_code, restaurant_id, status, source, confirmed_by, confirmed_at
  )
  select di.id, t.tag_code, t.restaurant_id, t.status, t.source, t.confirmed_by, t.confirmed_at
  from public.menu_sections ds
  join public.menu_items di on di.section_id = ds.id
  join public.item_tags t on t.item_id = di.origin_id
  where ds.menu_id = v_draft_id;

  insert into public.modifier_groups (
    restaurant_id, name, min_select, max_select, free_quantity, position, origin_id, draft_menu_id
  )
  select g.restaurant_id, g.name, g.min_select, g.max_select, g.free_quantity, g.position, g.id,
    v_draft_id
  from public.modifier_groups g
  where g.id in (
    select l.group_id
    from public.menu_sections s
    join public.menu_items i on i.section_id = s.id
    join public.item_modifier_groups l on l.item_id = i.id
    where s.menu_id = v_live.id
  );

  insert into public.modifier_options (
    group_id, restaurant_id, name, price_delta_cents, is_default, is_available, position,
    external_ref, origin_id
  )
  select dg.id, o.restaurant_id, o.name, o.price_delta_cents, o.is_default, o.is_available,
    o.position, o.external_ref, o.id
  from public.modifier_groups dg
  join public.modifier_options o on o.group_id = dg.origin_id
  where dg.draft_menu_id = v_draft_id;

  insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
  select di.id, dg.id, l.restaurant_id, l.position
  from public.menu_sections ds
  join public.menu_items di on di.section_id = ds.id
  join public.item_modifier_groups l on l.item_id = di.origin_id
  join public.modifier_groups dg on dg.origin_id = l.group_id and dg.draft_menu_id = v_draft_id
  where ds.menu_id = v_draft_id;

  return jsonb_build_object('ok', true, 'menu_id', v_draft_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Changing a draft
-- ---------------------------------------------------------------------------------------------

-- Each answers { ok: true } or { ok: false, error }: 'no_draft' (published or thrown away on another
-- screen), 'not_found' (what it points at is gone) or 'too_many'.

-- p_section: { id, name, description, availability_id }. A new one goes last.
create function public.save_menu_section(p_menu_id uuid, p_section jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
  v_id uuid := (p_section ->> 'id')::uuid;
  v_window uuid := (p_section ->> 'availability_id')::uuid;
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  if v_id is null then
    raise exception 'A section needs an id' using errcode = '22023';
  end if;
  if v_window is not null and not exists (
    select 1 from public.availability_windows w
    where w.id = v_window and w.restaurant_id = v_menu.restaurant_id
  ) then
    return private.menu_refusal('not_found');
  end if;

  update public.menu_sections s
  set name = btrim(p_section ->> 'name'),
    description = nullif(btrim(p_section ->> 'description'), ''),
    availability_id = v_window
  where s.id = v_id and s.menu_id = v_menu.id;
  if not found then
    if (select count(*) from public.menu_sections s where s.menu_id = v_menu.id)
      >= (private.menu_limits()).sections
    then
      return private.menu_refusal('too_many');
    end if;
    insert into public.menu_sections (
      id, menu_id, restaurant_id, name, description, availability_id, position
    )
    select v_id, v_menu.id, v_menu.restaurant_id, btrim(p_section ->> 'name'),
      nullif(btrim(p_section ->> 'description'), ''), v_window, coalesce(max(s.position) + 1, 0)
    from public.menu_sections s
    where s.menu_id = v_menu.id;
  end if;
  update public.menus set updated_at = now() where id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- p_item: { id, section_id, name, description, base_price_cents, badges, extras,
--   variants: [{ id, name, price_cents, is_default }], choice_ids: [],
--   tags: [{ code, status, confirmed }] }.
-- The lists are everything the dish has: what is missing from them goes. Saving a dish is the owner
-- having looked at it, so it no longer needs review. A tag the owner added or changed is theirs and
-- confirmed; one the AI suggested stays unconfirmed until it comes with confirmed: true.
create function public.save_menu_item(p_menu_id uuid, p_item jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
  v_user_id uuid := (select auth.uid());
  v_id uuid := (p_item ->> 'id')::uuid;
  v_section_id uuid := (p_item ->> 'section_id')::uuid;
  v_variants jsonb := coalesce(p_item -> 'variants', '[]');
  v_choices uuid[] := array(
    select c.value::uuid
    from jsonb_array_elements_text(coalesce(p_item -> 'choice_ids', '[]')) with ordinality c (value, n)
    order by c.n
  );
  v_tags jsonb := coalesce(p_item -> 'tags', '[]');
  v_badges text[] := array(
    select jsonb_array_elements_text(coalesce(p_item -> 'badges', '[]'))
  );
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  if v_id is null then
    raise exception 'A dish needs an id' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.menu_sections s where s.id = v_section_id and s.menu_id = v_menu.id
  ) then
    return private.menu_refusal('not_found');
  end if;
  if exists (
    select 1
    from unnest(v_choices) c (id)
    where not exists (
      select 1 from public.modifier_groups g where g.id = c.id and g.draft_menu_id = v_menu.id
    )
  ) then
    return private.menu_refusal('not_found');
  end if;
  if jsonb_array_length(v_variants) > 20 or cardinality(v_choices) > 10 then
    return private.menu_refusal('too_many');
  end if;

  update public.menu_items i
  set section_id = v_section_id,
    position = case
      when i.section_id = v_section_id then i.position
      else (
        select coalesce(max(o.position) + 1, 0)
        from public.menu_items o where o.section_id = v_section_id
      )
    end,
    name = btrim(p_item ->> 'name'),
    description = nullif(btrim(p_item ->> 'description'), ''),
    base_price_cents = (p_item ->> 'base_price_cents')::int,
    badges = v_badges,
    extras = coalesce(p_item -> 'extras', '{}'),
    needs_review = false
  from public.menu_sections s
  where i.id = v_id and s.id = i.section_id and s.menu_id = v_menu.id;
  if not found then
    if (
      select count(*)
      from public.menu_items i
      join public.menu_sections s on s.id = i.section_id
      where s.menu_id = v_menu.id
    ) >= (private.menu_limits()).items then
      return private.menu_refusal('too_many');
    end if;
    insert into public.menu_items (
      id, section_id, restaurant_id, name, description, base_price_cents, badges, extras, position
    )
    select v_id, v_section_id, v_menu.restaurant_id, btrim(p_item ->> 'name'),
      nullif(btrim(p_item ->> 'description'), ''), (p_item ->> 'base_price_cents')::int, v_badges,
      coalesce(p_item -> 'extras', '{}'), coalesce(max(i.position) + 1, 0)
    from public.menu_items i
    where i.section_id = v_section_id;
  end if;

  -- Sizes. No size is the default while they change, because only one may be at any moment.
  delete from public.item_variants v
  where v.item_id = v_id
    and v.id not in (select (x ->> 'id')::uuid from jsonb_array_elements(v_variants) x);
  update public.item_variants v set is_default = false where v.item_id = v_id and v.is_default;
  insert into public.item_variants as v (
    id, item_id, restaurant_id, name, price_cents, position, is_default
  )
  select (x.value ->> 'id')::uuid, v_id, v_menu.restaurant_id, btrim(x.value ->> 'name'),
    (x.value ->> 'price_cents')::int, x.n, coalesce((x.value ->> 'is_default')::boolean, false)
  from jsonb_array_elements(v_variants) with ordinality x (value, n)
  on conflict (id) do update
  set name = excluded.name, price_cents = excluded.price_cents, position = excluded.position,
    is_default = excluded.is_default
  where v.item_id = excluded.item_id;

  delete from public.item_modifier_groups l where l.item_id = v_id;
  insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
  select v_id, c.id, v_menu.restaurant_id, min(c.n)
  from unnest(v_choices) with ordinality c (id, n)
  group by c.id;

  delete from public.item_tags t
  where t.item_id = v_id
    and t.tag_code not in (select x ->> 'code' from jsonb_array_elements(v_tags) x);
  insert into public.item_tags as t (
    item_id, tag_code, restaurant_id, status, source, confirmed_by, confirmed_at
  )
  select v_id, x ->> 'code', v_menu.restaurant_id, (x ->> 'status')::public.tag_status, 'owner',
    v_user_id, now()
  from jsonb_array_elements(v_tags) x
  on conflict (item_id, tag_code) do update
  set status = excluded.status,
    source = case when t.status = excluded.status then t.source else excluded.source end,
    confirmed_by = excluded.confirmed_by,
    confirmed_at = excluded.confirmed_at
  where t.status <> excluded.status
    or (
      t.confirmed_at is null and exists (
        select 1 from jsonb_array_elements(v_tags) y
        where y ->> 'code' = t.tag_code and (y ->> 'confirmed')::boolean
      )
    );

  update public.menus set updated_at = now() where id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- p_choice: { id, name, min_select, max_select, free_quantity,
--   options: [{ id, name, price_delta_cents, is_default, is_available }] }.
create function public.save_menu_choice(p_menu_id uuid, p_choice jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
  v_id uuid := (p_choice ->> 'id')::uuid;
  v_options jsonb := coalesce(p_choice -> 'options', '[]');
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  if v_id is null or jsonb_array_length(v_options) = 0 then
    raise exception 'Choices need an id and at least one option' using errcode = '22023';
  end if;
  if jsonb_array_length(v_options) > 50 then
    return private.menu_refusal('too_many');
  end if;

  update public.modifier_groups g
  set name = btrim(p_choice ->> 'name'),
    min_select = (p_choice ->> 'min_select')::int,
    max_select = (p_choice ->> 'max_select')::int,
    free_quantity = coalesce((p_choice ->> 'free_quantity')::int, 0)
  where g.id = v_id and g.draft_menu_id = v_menu.id;
  if not found then
    if (select count(*) from public.modifier_groups g where g.draft_menu_id = v_menu.id)
      >= (private.menu_limits()).choices
    then
      return private.menu_refusal('too_many');
    end if;
    insert into public.modifier_groups (
      id, restaurant_id, name, min_select, max_select, free_quantity, position, draft_menu_id
    )
    select v_id, v_menu.restaurant_id, btrim(p_choice ->> 'name'),
      (p_choice ->> 'min_select')::int, (p_choice ->> 'max_select')::int,
      coalesce((p_choice ->> 'free_quantity')::int, 0), coalesce(max(g.position) + 1, 0), v_menu.id
    from public.modifier_groups g
    where g.draft_menu_id = v_menu.id;
  end if;

  delete from public.modifier_options o
  where o.group_id = v_id
    and o.id not in (select (x ->> 'id')::uuid from jsonb_array_elements(v_options) x);
  insert into public.modifier_options as o (
    id, group_id, restaurant_id, name, price_delta_cents, is_default, is_available, position
  )
  select (x.value ->> 'id')::uuid, v_id, v_menu.restaurant_id, btrim(x.value ->> 'name'),
    coalesce((x.value ->> 'price_delta_cents')::int, 0),
    coalesce((x.value ->> 'is_default')::boolean, false),
    coalesce((x.value ->> 'is_available')::boolean, true), x.n
  from jsonb_array_elements(v_options) with ordinality x (value, n)
  on conflict (id) do update
  set name = excluded.name, price_delta_cents = excluded.price_delta_cents,
    is_default = excluded.is_default, is_available = excluded.is_available,
    position = excluded.position
  where o.group_id = excluded.group_id;

  update public.menus set updated_at = now() where id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Takes the choices off every dish of the draft.
create function public.delete_menu_choice(p_menu_id uuid, p_choice_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  delete from public.modifier_groups g where g.id = p_choice_id and g.draft_menu_id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- p_order: [{ section_id, item_ids: [] }], the sections in order and each one's dishes in order. A
-- dish listed under another section moves there. Anything not listed keeps its place.
create function public.sort_menu(p_menu_id uuid, p_order jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  update public.menu_sections s
  set position = x.n
  from jsonb_array_elements(p_order) with ordinality x (value, n)
  where s.id = (x.value ->> 'section_id')::uuid and s.menu_id = v_menu.id;

  update public.menu_items i
  set section_id = target.id, position = y.n
  from jsonb_array_elements(p_order) x (value)
  cross join lateral jsonb_array_elements_text(coalesce(x.value -> 'item_ids', '[]'))
    with ordinality y (id, n)
  join public.menu_sections target
    on target.id = (x.value ->> 'section_id')::uuid and target.menu_id = v_menu.id
  where i.id = y.id::uuid
    and exists (
      select 1 from public.menu_sections s where s.id = i.section_id and s.menu_id = v_menu.id
    );
  update public.menus set updated_at = now() where id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- "These look right" for several dishes at once. It says nothing about their allergens.
create function public.mark_dishes_reviewed(p_menu_id uuid, p_item_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_menu public.menus := private.open_draft(p_menu_id);
begin
  if v_menu.id is null then
    return private.menu_refusal('no_draft');
  end if;
  update public.menu_items i
  set needs_review = false
  from public.menu_sections s
  where i.id = any (p_item_ids) and i.needs_review and s.id = i.section_id
    and s.menu_id = v_menu.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Publishing
-- ---------------------------------------------------------------------------------------------

-- { ok: true, menu_id, version } with the live menu, or { ok: false, error }:
-- * 'no_draft'
-- * 'allergens_not_checked': the owner has not ticked that the allergen and diet tags are right.
--   Ticking confirms every tag that is still the AI's suggestion, as the owner, now.
-- * 'empty': no dish to publish
-- * 'no_price' or 'needs_review', with item_ids: dishes to put right first
-- * 'name_taken': another live menu has this name
create function public.publish_menu(p_menu_id uuid, p_allergens_checked boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_draft public.menus := private.open_draft(p_menu_id);
  v_user_id uuid := (select auth.uid());
  v_live public.menus;
  v_items uuid[];
  v_old_items uuid[];
  v_old_sections uuid[];
  v_old_groups uuid[];
begin
  if v_draft.id is null then
    return private.menu_refusal('no_draft');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('menus:' || v_draft.restaurant_id, 0));

  if not exists (
    select 1
    from public.menu_sections s
    join public.menu_items i on i.section_id = s.id
    where s.menu_id = v_draft.id
  ) then
    return private.menu_refusal('empty');
  end if;

  select array_agg(i.id order by s.position, i.position) into v_items
  from public.menu_sections s
  join public.menu_items i on i.section_id = s.id
  where s.menu_id = v_draft.id and i.base_price_cents is null
    and not exists (select 1 from public.item_variants v where v.item_id = i.id);
  if v_items is not null then
    return private.menu_refusal('no_price', jsonb_build_object('item_ids', to_jsonb(v_items)));
  end if;

  select array_agg(i.id order by s.position, i.position) into v_items
  from public.menu_sections s
  join public.menu_items i on i.section_id = s.id
  where s.menu_id = v_draft.id and i.needs_review;
  if v_items is not null then
    return private.menu_refusal('needs_review', jsonb_build_object('item_ids', to_jsonb(v_items)));
  end if;

  if p_allergens_checked is not true then
    return private.menu_refusal('allergens_not_checked');
  end if;

  -- The live menu this replaces: the one it was copied from, or for a draft made from nothing (an
  -- import, say) the one with its name.
  select m.* into v_live
  from public.menus m
  where m.restaurant_id = v_draft.restaurant_id and m.status = 'published'
    and (
      m.id = v_draft.draft_of
      or (v_draft.draft_of is null and lower(m.name) = lower(v_draft.name))
    )
  for update;
  if exists (
    select 1 from public.menus m
    where m.restaurant_id = v_draft.restaurant_id and m.status = 'published'
      and lower(m.name) = lower(v_draft.name) and m.id is distinct from v_live.id
  ) then
    return private.menu_refusal('name_taken');
  end if;

  update public.item_tags t
  set confirmed_by = v_user_id, confirmed_at = now()
  from public.menu_items i
  join public.menu_sections s on s.id = i.section_id
  where t.item_id = i.id and s.menu_id = v_draft.id and t.confirmed_at is null;

  -- The first time, the draft itself becomes the live menu.
  if v_live.id is null then
    update public.modifier_groups g set draft_menu_id = null where g.draft_menu_id = v_draft.id;
    update public.menus m
    set status = 'published', draft_of = null, published_at = now(), published_by = v_user_id
    where m.id = v_draft.id
    returning m.* into v_live;
    perform private.audit(
      v_live.restaurant_id, 'menu.published', 'menus', v_live.id,
      jsonb_build_object('version', v_live.version)
    );
    return jsonb_build_object('ok', true, 'menu_id', v_live.id, 'version', v_live.version);
  end if;

  -- After that, the draft is written into the live menu: a row copied from a live one updates it, a
  -- new row moves over with the id it has, and a live row the draft no longer has goes.
  v_old_sections := array(select s.id from public.menu_sections s where s.menu_id = v_live.id);
  v_old_items := array(
    select i.id from public.menu_items i where i.section_id = any (v_old_sections)
  );
  v_old_groups := array(
    select distinct l.group_id from public.item_modifier_groups l
    where l.item_id = any (v_old_items)
  );

  -- Choices.
  update public.modifier_groups live
  set name = d.name, min_select = d.min_select, max_select = d.max_select,
    free_quantity = d.free_quantity, position = d.position
  from public.modifier_groups d
  where d.draft_menu_id = v_draft.id and live.id = d.origin_id;
  delete from public.modifier_options live
  using public.modifier_groups d
  where d.draft_menu_id = v_draft.id and live.group_id = d.origin_id
    and not exists (
      select 1 from public.modifier_options o where o.group_id = d.id and o.origin_id = live.id
    );
  update public.modifier_options live
  set name = o.name, price_delta_cents = o.price_delta_cents, is_default = o.is_default,
    is_available = o.is_available, position = o.position
  from public.modifier_options o
  join public.modifier_groups d on d.id = o.group_id
  where d.draft_menu_id = v_draft.id and live.id = o.origin_id and live.group_id = d.origin_id;
  update public.modifier_options o
  set group_id = d.origin_id
  from public.modifier_groups d
  where d.draft_menu_id = v_draft.id and d.origin_id is not null and o.group_id = d.id
    and o.origin_id is null;
  update public.modifier_groups g
  set draft_menu_id = null
  where g.draft_menu_id = v_draft.id and g.origin_id is null;

  -- Links to choices that have a live row point at it from here on.
  update public.item_modifier_groups l
  set group_id = d.origin_id
  from public.modifier_groups d
  where d.draft_menu_id = v_draft.id and d.origin_id is not null and l.group_id = d.id;

  -- Sections. A new one moves over with its dishes.
  update public.menu_sections live
  set name = d.name, description = d.description, position = d.position,
    availability_id = d.availability_id
  from public.menu_sections d
  where d.menu_id = v_draft.id and live.id = d.origin_id;

  -- Dishes, with their sizes, choices and tags. Whether one is available is the live menu's.
  update public.menu_items live
  set section_id = coalesce(s.origin_id, s.id), name = d.name, description = d.description,
    base_price_cents = d.base_price_cents, photo_path = d.photo_path, position = d.position,
    badges = d.badges, extras = d.extras, ai_confidence = d.ai_confidence,
    needs_review = d.needs_review, external_ref = d.external_ref
  from public.menu_items d
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and live.id = d.origin_id;

  update public.item_variants v
  set is_default = false
  from public.menu_items d
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and v.item_id = d.origin_id and v.is_default;
  delete from public.item_variants live
  using public.menu_items d, public.menu_sections s
  where s.id = d.section_id and s.menu_id = v_draft.id and live.item_id = d.origin_id
    and not exists (
      select 1 from public.item_variants v where v.item_id = d.id and v.origin_id = live.id
    );
  update public.item_variants live
  set name = v.name, price_cents = v.price_cents, position = v.position, is_default = v.is_default
  from public.item_variants v
  join public.menu_items d on d.id = v.item_id
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and live.id = v.origin_id and live.item_id = d.origin_id;
  update public.item_variants v
  set item_id = d.origin_id
  from public.menu_items d
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and d.origin_id is not null and v.item_id = d.id
    and v.origin_id is null;

  delete from public.item_modifier_groups l
  using public.menu_items d, public.menu_sections s
  where s.id = d.section_id and s.menu_id = v_draft.id and l.item_id = d.origin_id;
  insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
  select d.origin_id, l.group_id, l.restaurant_id, l.position
  from public.item_modifier_groups l
  join public.menu_items d on d.id = l.item_id
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and d.origin_id is not null;

  delete from public.item_tags t
  using public.menu_items d, public.menu_sections s
  where s.id = d.section_id and s.menu_id = v_draft.id and t.item_id = d.origin_id;
  insert into public.item_tags (
    item_id, tag_code, restaurant_id, status, source, confirmed_by, confirmed_at
  )
  select d.origin_id, t.tag_code, t.restaurant_id, t.status, t.source, t.confirmed_by,
    t.confirmed_at
  from public.item_tags t
  join public.menu_items d on d.id = t.item_id
  join public.menu_sections s on s.id = d.section_id
  where s.menu_id = v_draft.id and d.origin_id is not null;

  -- What the draft no longer has, read before the new rows move and the draft goes.
  delete from public.menu_items i
  where i.id = any (v_old_items)
    and not exists (
      select 1
      from public.menu_items d
      join public.menu_sections s on s.id = d.section_id
      where s.menu_id = v_draft.id and d.origin_id = i.id
    );
  update public.menu_items d
  set section_id = s.origin_id
  from public.menu_sections s
  where s.menu_id = v_draft.id and s.origin_id is not null and d.section_id = s.id
    and d.origin_id is null;
  update public.menu_sections s
  set menu_id = v_live.id
  where s.menu_id = v_draft.id and s.origin_id is null;
  -- A dish copied from a live one that the owner moved into a new section came along with it. Its
  -- live row is in that section already.
  delete from public.menu_items d
  using public.menu_sections s
  where s.id = d.section_id and s.menu_id = v_live.id and d.origin_id is not null;
  delete from public.menu_sections s
  where s.id = any (v_old_sections)
    and not exists (
      select 1 from public.menu_sections d where d.menu_id = v_draft.id and d.origin_id = s.id
    );

  delete from public.menus m where m.id = v_draft.id;
  delete from public.modifier_groups g
  where g.id = any (v_old_groups)
    and not exists (select 1 from public.item_modifier_groups l where l.group_id = g.id);

  update public.menus m
  set name = v_draft.name, version = m.version + 1, published_at = now(),
    published_by = v_user_id, source_import_id = v_draft.source_import_id
  where m.id = v_live.id
  returning m.* into v_live;
  perform private.audit(
    v_live.restaurant_id, 'menu.published', 'menus', v_live.id,
    jsonb_build_object('version', v_live.version)
  );
  return jsonb_build_object('ok', true, 'menu_id', v_live.id, 'version', v_live.version);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Taking a menu down
-- ---------------------------------------------------------------------------------------------

-- Guests stop seeing a live menu (the patio closes for the winter), and nothing is lost: its draft,
-- with whatever the owner changed in it, becomes a menu that is not live, to publish again later.
-- { ok: true, menu_id } is that draft; or { ok: false, error: 'not_found' }. The old live rows stay
-- archived, because orders and rewards point at them.
create function public.take_down_menu(p_menu_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- Checks who is asking and that the menu is live, and locks it.
  v_opened jsonb := public.edit_menu(p_menu_id);
  v_restaurant_id uuid;
begin
  if not (v_opened ->> 'ok')::boolean then
    return v_opened;
  end if;
  update public.menus m set draft_of = null where m.id = (v_opened ->> 'menu_id')::uuid;
  update public.menus m set status = 'archived' where m.id = p_menu_id
  returning m.restaurant_id into v_restaurant_id;
  perform private.audit(v_restaurant_id, 'menu.taken_down', 'menus', p_menu_id, '{}');
  return v_opened;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Sold out
-- ---------------------------------------------------------------------------------------------

-- p_state: 'available', 'sold_out_today' (until 5 in the morning where the restaurant is, so a late
-- night stays one day) or 'unavailable' (until someone says otherwise). p_item_id is a live dish or
-- its copy in a draft; either way the live menu changes at once. A dish that is not live yet keeps
-- it for when it is.
create function public.set_dish_availability(p_item_id uuid, p_state text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item public.menu_items;
  v_timezone text;
  v_until timestamptz;
begin
  perform private.require_user(false);
  if p_state is null or p_state not in ('available', 'sold_out_today', 'unavailable') then
    raise exception 'Unknown state' using errcode = '22023';
  end if;
  select i.* into v_item
  from public.menu_items i
  where i.id = (
    select coalesce(x.origin_id, x.id) from public.menu_items x where x.id = p_item_id
  ) and private.is_member(i.restaurant_id);
  if v_item.id is null then
    return private.menu_refusal('not_found');
  end if;

  if p_state = 'sold_out_today' then
    select r.timezone into v_timezone from public.restaurants r where r.id = v_item.restaurant_id;
    v_until := (
      date_trunc('day', (now() at time zone v_timezone) - interval '5 hours') + interval '29 hours'
    ) at time zone v_timezone;
  end if;
  update public.menu_items i
  set is_available = p_state <> 'unavailable', sold_out_until = v_until
  where i.id = v_item.id;
  return jsonb_build_object(
    'ok', true, 'is_available', p_state <> 'unavailable', 'sold_out_until', v_until
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.open_draft(uuid) from public, anon, authenticated, service_role;
revoke all on function private.menu_refusal(text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.menu_limits() from public, anon, authenticated, service_role;
revoke all on function private.draft_menu_json(public.menus)
  from public, anon, authenticated, service_role;
revoke all on function private.menu_sections_json(uuid)
  from public, anon, authenticated, service_role;

revoke all on function public.get_draft_menu(uuid) from public, anon, service_role;
revoke all on function public.get_menu_preview(uuid) from public, anon, service_role;
revoke all on function public.get_managed_menus(uuid) from public, anon, service_role;
revoke all on function public.create_menu(uuid, uuid, text) from public, anon, service_role;
revoke all on function public.edit_menu(uuid) from public, anon, service_role;
revoke all on function public.save_menu_section(uuid, jsonb) from public, anon, service_role;
revoke all on function public.save_menu_item(uuid, jsonb) from public, anon, service_role;
revoke all on function public.save_menu_choice(uuid, jsonb) from public, anon, service_role;
revoke all on function public.delete_menu_choice(uuid, uuid) from public, anon, service_role;
revoke all on function public.sort_menu(uuid, jsonb) from public, anon, service_role;
revoke all on function public.mark_dishes_reviewed(uuid, uuid[]) from public, anon, service_role;
revoke all on function public.publish_menu(uuid, boolean) from public, anon, service_role;
revoke all on function public.take_down_menu(uuid) from public, anon, service_role;
revoke all on function public.set_dish_availability(uuid, text) from public, anon, service_role;

grant execute on function public.get_draft_menu(uuid) to authenticated;
grant execute on function public.get_menu_preview(uuid) to authenticated;
grant execute on function public.get_managed_menus(uuid) to authenticated;
grant execute on function public.create_menu(uuid, uuid, text) to authenticated;
grant execute on function public.edit_menu(uuid) to authenticated;
grant execute on function public.save_menu_section(uuid, jsonb) to authenticated;
grant execute on function public.save_menu_item(uuid, jsonb) to authenticated;
grant execute on function public.save_menu_choice(uuid, jsonb) to authenticated;
grant execute on function public.delete_menu_choice(uuid, uuid) to authenticated;
grant execute on function public.sort_menu(uuid, jsonb) to authenticated;
grant execute on function public.mark_dishes_reviewed(uuid, uuid[]) to authenticated;
grant execute on function public.publish_menu(uuid, boolean) to authenticated;
grant execute on function public.take_down_menu(uuid) to authenticated;
grant execute on function public.set_dish_availability(uuid, text) to authenticated;
