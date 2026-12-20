-- A menu put together in one go (20270101090000_faster_reads). What guests get to see is in
-- 070_public_api and 270_menu_drafts. This file compares the faster function with the one it
-- replaced, which reads dish by dish, on menus with every odd case in them.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(13);

-- As it was in 20261226090000_menu_drafts.
create function tests.menu_dish_by_dish(p_menu_id uuid)
returns jsonb
language sql
stable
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

-- Three menus of one restaurant: a live one, its draft, and one without sections.
insert into public.menus (id, restaurant_id, name, status, published_at, draft_of) values
  (tests.uid('odd_live'), tests.uid('rest_a'), 'Odd', 'published', now(), null),
  (tests.uid('odd_draft'), tests.uid('rest_a'), 'Odd', 'draft', null, tests.uid('odd_live')),
  (tests.uid('odd_empty'), tests.uid('rest_a'), 'Nothing yet', 'draft', null, null);

insert into public.availability_windows (id, restaurant_id, name, days, start_time, end_time)
values (tests.uid('odd_lunch'), tests.uid('rest_a'), 'Lunch', '{1,2,3}', '11:00', '14:30');

-- Sections share positions, so the name decides; the fifth has no dishes.
insert into public.menu_sections (id, menu_id, restaurant_id, name, description, position, availability_id)
select tests.uid('odd_' || m || '_s' || s), tests.uid('odd_' || m), tests.uid('rest_a'),
  'Section ' || (9 - s), case when s = 2 then 'About this section' end, s / 2,
  case when s = 3 then tests.uid('odd_lunch') end
from unnest(array['live', 'draft']) m, generate_series(1, 5) s;

-- Every third dish is sold in sizes and has no price of its own. Some are sold out, for good or
-- until a time. In the draft, most come from a live dish, whose "sold out" counts.
insert into public.menu_items (id, section_id, restaurant_id, name, description, base_price_cents,
  photo_path, position, is_available, sold_out_until, badges, extras, origin_id)
select tests.uid('odd_' || m || '_' || s || '_' || i), tests.uid('odd_' || m || '_s' || s),
  tests.uid('rest_a'), 'Dish ' || (20 - i), case when i % 4 > 0 then 'With bread.' end,
  case when i % 3 > 0 then 900 + i end, case when i % 2 = 0 then 'odd/' || i || '.webp' end, i / 2,
  (i + length(m)) % 5 > 0, case when (i + length(m)) % 4 = 0 then now() + interval '1 hour' end,
  case when i = 1 then array['popular', 'new'] else '{}' end,
  case when i = 2 then '{"note": ["a", 1]}' else '{}' end::jsonb,
  case when m = 'draft' and i % 6 > 0 then tests.uid('odd_live_' || s || '_' || i) end
from unnest(array['live', 'draft']) with ordinality as w (m, n), generate_series(1, 4) s,
  generate_series(1, 12) i
order by n;

insert into public.item_variants (item_id, restaurant_id, name, price_cents, position, is_default)
select tests.uid('odd_' || m || '_' || s || '_' || i), tests.uid('rest_a'), 'Size ' || (9 - v),
  1000 + v, v / 2, v = 2
from unnest(array['live', 'draft']) m, generate_series(1, 4) s, generate_series(3, 12, 3) i,
  generate_series(1, 3) v;

-- Groups share positions too. The fourth has no options, and no dish offers the fifth.
insert into public.modifier_groups (id, restaurant_id, name, min_select, max_select, free_quantity, position)
select tests.uid('odd_g' || g), tests.uid('rest_a'), 'Extras ' || (9 - g), g % 2,
  case when g < 3 then 3 end, g % 3, g / 2
from generate_series(1, 5) g;
insert into public.modifier_options (group_id, restaurant_id, name, price_delta_cents, position,
  is_default, is_available)
select tests.uid('odd_g' || g), tests.uid('rest_a'), 'Extra ' || (9 - o), 50 * o, o / 2, o = 1, o <> 3
from unnest(array[1, 2, 3, 5]) g, generate_series(1, 4) o;
insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
select tests.uid('odd_' || m || '_' || s || '_' || i), tests.uid('odd_g' || ((i + k) % 4 + 1)),
  tests.uid('rest_a'), k / 2
from unnest(array['live', 'draft']) m, generate_series(1, 4) s, generate_series(1, 12) i,
  generate_series(0, 2) k
where i % 5 > 0;

-- Dishes with only confirmed tags, only suggestions, both, and none.
insert into public.item_tags (item_id, tag_code, restaurant_id, status, source, confirmed_at)
select tests.uid('odd_' || m || '_' || s || '_' || i), t.code, tests.uid('rest_a'), 'contains',
  case when i % 4 = 1 then 'ai' else 'owner' end::public.tag_source,
  case when i % 4 = 2 or (i % 4 = 3 and t.nth % 2 = 0) then now() end
from unnest(array['live', 'draft']) m, generate_series(1, 4) s, generate_series(1, 12) i,
  (select code, row_number() over (order by position, code) as nth from public.tags) t
where i % 4 > 0 and (t.nth + s + i) % 5 = 0;

-- ---------------------------------------------------------------------------------------------
-- The same answer
-- ---------------------------------------------------------------------------------------------

select is(
  private.menu_sections_json(tests.uid('odd_live')), tests.menu_dish_by_dish(tests.uid('odd_live')),
  'a live menu is the same, put together in one go or dish by dish'
);
select is(
  private.menu_sections_json(tests.uid('odd_draft')),
  tests.menu_dish_by_dish(tests.uid('odd_draft')),
  'and so is a draft, with its dishes from the live menu'
);
select is(
  (select count(*)::int from public.menus m
   where private.menu_sections_json(m.id) is distinct from tests.menu_dish_by_dish(m.id)),
  0,
  'and every other menu of the test world'
);
select is(
  private.menu_sections_json(tests.uid('odd_empty')), '[]'::jsonb, 'a menu without sections is empty'
);
select is(private.menu_sections_json(gen_random_uuid()), '[]'::jsonb, 'and so is one nobody has');

-- The comparison means something only when the odd cases are in it.
create temporary table dishes as
select item, s ->> 'name' as section
from jsonb_array_elements(private.menu_sections_json(tests.uid('odd_draft'))) s,
  jsonb_array_elements(s -> 'items') item;
select is(
  (select array_agg(s ->> 'name' order by n)
   from jsonb_array_elements(private.menu_sections_json(tests.uid('odd_live')))
     with ordinality as x (s, n)),
  array['Section 8', 'Section 6', 'Section 7', 'Section 4', 'Section 5'],
  'sections come by position, then by name'
);
select is((select count(*)::int from dishes), 48, 'four sections of twelve dishes');
select is(
  (select count(distinct item -> 'modifier_groups')::int from dishes), 5,
  'four mixes of extras, and dishes without any'
);
select ok(
  (select bool_or(item -> 'tags' <> '[]' and (item ->> 'allergens_unconfirmed')::boolean)
   from dishes),
  'a dish can have confirmed tags and suggestions side by side'
);
select ok(
  (select bool_or(item -> 'tags' = '[]' and (item ->> 'allergens_unconfirmed')::boolean)
   from dishes),
  'a dish with only suggestions shows no tag, and says its allergens are not confirmed'
);

-- ---------------------------------------------------------------------------------------------
-- The board
-- ---------------------------------------------------------------------------------------------

select is(
  (select count(*)::int from public.orders o
   where private.order_json_as(o.id, null, true) is distinct from private.order_json(o.id)),
  0,
  'an order on the board is the order everywhere else'
);
select is(
  (select pg_get_expr(i.indpred, i.indrelid) is not null from pg_index i
   where i.indexrelid = 'public.orders_on_board_idx'::regclass),
  true,
  'orders still being made have an index of their own'
);
select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname in ('private.menu_sections_json', 'public.get_orders_board')
      and has_function_privilege('anon', p.oid, 'execute')
  ),
  'and visitors still cannot call either'
);

select * from finish();
rollback;
