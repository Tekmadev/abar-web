-- Menu drafts: who may edit one, that a draft copies the whole live menu, that editing it changes
-- nothing guests see, that publishing writes it into the live menu in one go and keeps ids, and that
-- no allergen tag goes live without the owner's tick.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(91);

-- Restaurant A starts with its live menu only. It is the menu "Dinner", with a section "Pasta".
delete from public.menus where id = tests.uid('menu_a_draft');
-- The AI's suggestion on the live dish counts as checked here, so that a copy can be compared.
update public.item_tags set confirmed_at = now() where item_id = tests.uid('item_a_published');
update public.offers set reward_item_id = tests.uid('item_a_published')
where id = tests.uid('offer_a');

create temporary table kept (name text primary key, value jsonb);
grant select, insert, update on kept to authenticated, anon;

create function tests.keep(p_name text, p_value jsonb)
returns jsonb
language sql
as $$
  insert into kept values (p_name, p_value)
  on conflict (name) do update set value = excluded.value
  returning value
$$;
create function tests.kept(p_name text)
returns jsonb
language sql
stable
as $$ select value from kept where name = p_name $$;
create function tests.draft_id()
returns uuid
language sql
stable
as $$ select (value ->> 'menu_id')::uuid from kept where name = 'draft' $$;
-- The live menu as guests get it, without what every publish changes.
create function tests.live()
returns jsonb
language sql
stable
as $$ select public.get_published_menu('test-a') -> 'menus' -> 0 -> 'sections' $$;
-- The dish of the draft that was copied from the live one, as the editor has it.
create function tests.draft_dish()
returns jsonb
language sql
stable
as $$
  select item
  from jsonb_array_elements(public.get_draft_menu(tests.draft_id()) -> 'sections') s,
    jsonb_array_elements(s -> 'items') item
  where item ->> 'live_item_id' = tests.uid('item_a_published')::text
$$;
-- What the page sends to save that dish, with some of it changed.
create function tests.dish(p_changes jsonb default '{}')
returns jsonb
language sql
stable
as $$
  select (d - 'live_item_id' - 'photo_path' - 'is_available' - 'sold_out_until' - 'needs_review'
      - 'ai_confidence' - 'review_reasons')
    || jsonb_build_object(
      'section_id', public.get_draft_menu(tests.draft_id()) #>> '{sections,0,id}'
    ) || p_changes
  from tests.draft_dish() d
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.edit_menu(tests.uid('menu_a_published'))$$, '42501', null,
  'nobody edits a menu without signing in'
);
select throws_ok(
  $$select public.get_menu_preview(tests.uid('menu_a_published'))$$, '42501', null,
  'nor sees a preview'
);

select tests.authenticate_as('owner_b');
select is(
  public.edit_menu(tests.uid('menu_a_published')), '{"ok": false, "error": "not_found"}',
  'another restaurant''s owner finds no menu to edit'
);
select throws_ok(
  $$select * from public.get_managed_menus(tests.uid('rest_a'))$$, '42501', null,
  'nor its list of menus'
);
select is(
  public.get_menu_preview(tests.uid('menu_a_published')), null, 'nor its preview'
);
select throws_ok(
  $$select public.create_menu(tests.uid('rest_a'), tests.uid('menu_new'), 'Brunch')$$, '42501', null,
  'nor starts a menu there'
);
select is(
  public.set_dish_availability(tests.uid('item_a_published'), 'unavailable') ->> 'error',
  'not_found', 'nor marks its dish sold out'
);

select tests.authenticate_as('guest_g');
select is(
  public.edit_menu(tests.uid('menu_a_published')) ->> 'error', 'not_found',
  'a guest finds no menu to edit'
);

-- ---------------------------------------------------------------------------------------------
-- A draft is a copy
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select tests.keep('live before', tests.live());
select is(
  (select jsonb_build_object('live', live_menu_id, 'draft', draft_menu_id, 'items', items)
   from public.get_managed_menus(tests.uid('rest_a'))),
  jsonb_build_object('live', tests.uid('menu_a_published'), 'draft', null, 'items', 1),
  'the live menu is listed, with no draft yet'
);
select ok(
  (tests.keep('draft', public.edit_menu(tests.uid('menu_a_published'))) ->> 'ok')::boolean,
  'owner A starts editing the live menu'
);
select is(
  public.edit_menu(tests.uid('menu_a_published')), tests.kept('draft'),
  'starting again opens the same draft'
);
select is(
  (select array_agg(draft_menu_id) from public.get_managed_menus(tests.uid('rest_a'))),
  array[tests.draft_id()], 'the list shows the draft beside its live menu, as one'
);
select is(
  tests.draft_dish() - 'id' - 'variants' - 'choice_ids',
  jsonb_build_object(
    'live_item_id', tests.uid('item_a_published'), 'name', 'Spaghetti',
    'description', 'Tomato and basil', 'base_price_cents', 1800, 'photo_path', null,
    'is_available', true, 'sold_out_until', null, 'badges', '[]'::jsonb, 'extras', '{}'::jsonb,
    'needs_review', false, 'review_reasons', '[]'::jsonb, 'ai_confidence', null,
    'tags', jsonb_build_array(
      jsonb_build_object('code', 'gluten', 'kind', 'allergen', 'status', 'contains',
        'source', 'ai', 'confirmed', true),
      jsonb_build_object('code', 'vegetarian', 'kind', 'diet', 'status', 'contains',
        'source', 'owner', 'confirmed', true)
    )
  ),
  'the dish is copied, tags and confirmations included'
);
select isnt(
  tests.draft_dish() ->> 'id', tests.uid('item_a_published')::text, 'the copy is a dish of its own'
);
select is(
  (select jsonb_agg(v - 'id') from jsonb_array_elements(tests.draft_dish() -> 'variants') v),
  '[{"name": "Half", "price_cents": 1200, "is_default": false},
    {"name": "Full", "price_cents": 1800, "is_default": true}]'::jsonb,
  'with its sizes'
);
select is(
  public.get_draft_menu(tests.draft_id()) #> '{choices,0}' ->> 'id',
  tests.draft_dish() #>> '{choice_ids,0}', 'and its own copy of the choices'
);
select isnt(
  tests.draft_dish() #>> '{choice_ids,0}', tests.uid('group_a')::text,
  'which are not the live ones'
);
select is(
  public.get_menu_preview(tests.draft_id()) #> '{menus,0,sections,0,items,0,tags}',
  tests.live() #> '{0,items,0,tags}', 'the preview shows the dish as a guest will see it'
);

select ok(
  (public.publish_menu(tests.draft_id(), true) ->> 'ok')::boolean,
  'publishing a draft nobody changed works'
);
select is(tests.live(), tests.kept('live before'), 'and leaves the live menu exactly as it was, ids too');
select is(
  (select array[version, (published_by = tests.uid('owner_a'))::int] from public.menus
   where id = tests.uid('menu_a_published')),
  array[2, 1], 'as version 2, published by owner A'
);
select is(
  (select count(*)::int from public.menus where restaurant_id = tests.uid('rest_a')), 1,
  'the draft is gone'
);
select is(
  (select count(*)::int from public.modifier_groups where restaurant_id = tests.uid('rest_a')), 1,
  'and so is its copy of the choices'
);

-- ---------------------------------------------------------------------------------------------
-- Editing changes nothing guests see
-- ---------------------------------------------------------------------------------------------

select tests.keep('draft', public.edit_menu(tests.uid('menu_a_published')));
select is(
  public.save_menu_section(
    tests.draft_id(),
    jsonb_build_object('id', tests.uid('new_section'), 'name', ' Dolci ', 'description', '')
  ),
  '{"ok": true}', 'a new section'
);
select is(
  public.save_menu_section(
    tests.draft_id(),
    jsonb_build_object('id', tests.uid('new_section'), 'name', 'Dolci', 'description', 'Homemade')
  ),
  '{"ok": true}', 'saved again, it is changed'
);
select is(
  (select jsonb_agg(s ->> 'name') from jsonb_array_elements(
    public.get_draft_menu(tests.draft_id()) -> 'sections') s),
  '["Pasta", "Dolci"]', 'there is one of it, last'
);
select is(
  public.save_menu_section(
    tests.draft_id(),
    jsonb_build_object('id', tests.uid('section_x'), 'name', 'X', 'availability_id',
      tests.uid('window_b'))
  ) ->> 'error',
  'not_found', 'a section cannot use another restaurant''s hours'
);

select is(
  public.save_menu_choice(tests.draft_id(), jsonb_build_object(
    'id', tests.draft_dish() #>> '{choice_ids,0}', 'name', 'Pick a sauce', 'min_select', 1,
    'max_select', 1, 'options', jsonb_build_array(
      (public.get_draft_menu(tests.draft_id()) #> '{choices,0,options,0}') || '{"name": "Pomodoro"}',
      jsonb_build_object('id', tests.uid('option_new'), 'name', 'Pesto', 'price_delta_cents', 250)
    )
  )),
  '{"ok": true}', 'the choices change: one option renamed, one gone, one new'
);
select is(
  public.save_menu_choice(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('group_new'), 'name', 'Add cheese', 'min_select', 0, 'max_select', null,
    'options', jsonb_build_array(
      jsonb_build_object('id', tests.uid('option_cheese'), 'name', 'Parmigiano')
    )
  )),
  '{"ok": true}', 'and there are new ones'
);
select is(
  public.save_menu_item(tests.draft_id(), tests.dish(jsonb_build_object(
    'name', 'Spaghetti al pomodoro',
    'section_id', tests.uid('new_section'),
    'variants', jsonb_build_array(
      (tests.draft_dish() #> '{variants,0}') || '{"price_cents": 1300, "is_default": true}',
      jsonb_build_object('id', tests.uid('variant_new'), 'name', 'Family', 'price_cents', 4200,
        'is_default', false)
    ),
    'choice_ids', jsonb_build_array(tests.uid('group_new'), tests.draft_dish() #> '{choice_ids,0}'),
    'tags', '[{"code": "gluten", "status": "contains"}, {"code": "dairy", "status": "may_contain"}]'::jsonb
  ))),
  '{"ok": true}', 'the dish changes: name, section, sizes, choices and tags'
);
select is(
  public.save_menu_item(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('item_new'), 'section_id', tests.uid('new_section'), 'name', 'Tiramisu',
    'base_price_cents', 900
  )),
  '{"ok": true}', 'a new dish'
);
select is(
  public.save_menu_item(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('item_new'), 'section_id', tests.uid('new_section'), 'name', 'Tiramisu',
    'base_price_cents', 950, 'badges', '["popular"]'::jsonb
  )),
  '{"ok": true}', 'saved twice, it is there once'
);
select is(
  public.sort_menu(tests.draft_id(), jsonb_build_array(
    jsonb_build_object(
      'section_id', public.get_draft_menu(tests.draft_id()) #> '{sections,0,id}', 'item_ids', '[]'::jsonb
    ),
    jsonb_build_object('section_id', tests.uid('new_section'), 'item_ids',
      jsonb_build_array(tests.uid('item_new'), tests.draft_dish() -> 'id'))
  )),
  '{"ok": true}', 'the dishes change places'
);
select is(tests.live(), tests.kept('live before'), 'guests still see the menu as it was');
select is(
  (select jsonb_agg(i ->> 'name') from jsonb_array_elements(
    public.get_menu_preview(tests.draft_id()) #> '{menus,0,sections,1,items}') i),
  '["Tiramisu", "Spaghetti al pomodoro"]', 'while the preview has the changes'
);

-- What a draft refuses.
select is(
  public.save_menu_item(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('item_x'), 'section_id', tests.uid('section_a_published'), 'name', 'X'
  )) ->> 'error',
  'not_found', 'a dish cannot go into a section of the live menu'
);
select is(
  public.save_menu_item(
    tests.draft_id(), tests.dish(jsonb_build_object('choice_ids', jsonb_build_array(tests.uid('group_a'))))
  ) ->> 'error',
  'not_found', 'nor use the live choices'
);
select throws_ok(
  $$select public.save_menu_item(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('item_a_published'), 'section_id', tests.uid('new_section'), 'name', 'Mine',
    'base_price_cents', 1))$$,
  '23505', null, 'nor take over a live dish by its id'
);
select throws_ok(
  $$select public.save_menu_choice(tests.draft_id(), jsonb_build_object(
    'id', tests.uid('group_a'), 'name', 'Mine', 'min_select', 0,
    'options', '[{"id": "00000000-0000-4000-8000-000000000001", "name": "X"}]'::jsonb))$$,
  '23505', null, 'nor the live choices by theirs'
);
select throws_ok(
  $$select public.save_menu_item(tests.draft_id(), tests.dish('{"base_price_cents": -1}'))$$,
  '23514', null, 'nor have a price below zero'
);
select throws_ok(
  $$update public.modifier_options set price_delta_cents = 0 where id = tests.uid('option_a_cream')$$,
  '42501', null, 'a client cannot change the live choices directly'
);
select throws_ok(
  $$update public.modifier_groups set draft_menu_id = null$$, '42501', null,
  'nor make draft choices live'
);
select throws_ok(
  $$update public.menu_items set origin_id = tests.uid('item_b_published')$$, '42501', null,
  'nor say what a dish was copied from'
);

-- ---------------------------------------------------------------------------------------------
-- Publishing writes it into the live menu
-- ---------------------------------------------------------------------------------------------

-- Meanwhile the kitchen runs out of the live dish.
select is(
  public.set_dish_availability(tests.uid('item_a_published'), 'sold_out_today') ->> 'is_available',
  'true', 'the live dish is sold out today'
);
select is(
  public.publish_menu(tests.draft_id(), false), '{"ok": false, "error": "allergens_not_checked"}',
  'nothing is published until the owner ticks that the allergens are right'
);
select is(
  public.publish_menu(tests.draft_id(), null) ->> 'error', 'allergens_not_checked',
  'and no answer is not a yes'
);
select is(tests.live() #>> '{0,name}', 'Pasta', 'the live menu has not changed');
select is(
  public.publish_menu(tests.draft_id(), true),
  jsonb_build_object('ok', true, 'menu_id', tests.uid('menu_a_published'), 'version', 3),
  'with the tick, the changes go live, in the menu that was there'
);
select is(
  (select jsonb_agg(s ->> 'name') from jsonb_array_elements(tests.live()) s),
  '["Pasta", "Dolci"]', 'the new section is live'
);
select is(tests.live() #>> '{1,id}', tests.uid('new_section')::text, 'with the id it had');
select is(
  (select jsonb_agg(i ->> 'id') from jsonb_array_elements(tests.live() #> '{1,items}') i),
  jsonb_build_array(tests.uid('item_new'), tests.uid('item_a_published')),
  'the dishes are in their new order, and the one that was live keeps its id'
);
select is(
  tests.live() #> '{1,items,1,variants}',
  jsonb_build_array(
    jsonb_build_object('id', tests.uid('variant_a_published_half'), 'name', 'Half',
      'price_cents', 1300, 'is_default', true),
    jsonb_build_object('id', tests.uid('variant_new'), 'name', 'Family', 'price_cents', 4200,
      'is_default', false)
  ),
  'its sizes too: one changed, one gone, one new'
);
select is(
  (select jsonb_agg(g ->> 'id') from jsonb_array_elements(
    tests.live() #> '{1,items,1,modifier_groups}') g),
  jsonb_build_array(tests.uid('group_new'), tests.uid('group_a')),
  'its choices, the live ones by their id'
);
select is(
  (select jsonb_agg(jsonb_build_array(o -> 'id', o -> 'name')) from jsonb_array_elements(
    tests.live() #> '{1,items,1,modifier_groups,1,options}') o),
  jsonb_build_array(
    jsonb_build_array(tests.uid('option_a_tomato'), 'Pomodoro'),
    jsonb_build_array(tests.uid('option_new'), 'Pesto')
  ),
  'with their options'
);
select is(
  (select jsonb_object_agg(t ->> 'code', t ->> 'status') from jsonb_array_elements(
    tests.live() #> '{1,items,1,tags}') t),
  '{"gluten": "contains", "dairy": "may_contain"}', 'and its tags'
);
select ok(
  tests.live() #>> '{1,items,1,sold_out_until}' is not null,
  'a dish that ran out while the draft was open stays sold out'
);
select is(
  (select reward_item_id from public.offers where id = tests.uid('offer_a')),
  tests.uid('item_a_published'), 'a reward still points at its dish'
);
select is(
  public.publish_menu(tests.draft_id(), true) ->> 'error', 'no_draft',
  'there is nothing left to publish'
);
select is(
  public.save_menu_item(tests.draft_id(), '{}') ->> 'error', 'no_draft', 'or to change'
);

-- What the draft leaves out goes from the live menu.
select tests.keep('draft', public.edit_menu(tests.uid('menu_a_published')));
select is(
  tests.rows($$delete from public.menu_items where section_id in (
    select id from public.menu_sections where menu_id = tests.draft_id())
    and origin_id = tests.uid('item_a_published')$$),
  1, 'owner A takes the dish off the draft'
);
select is(
  tests.rows($$delete from public.menu_sections where menu_id = tests.draft_id() and name = 'Pasta'$$),
  1, 'and the empty section'
);
select ok((public.publish_menu(tests.draft_id(), true) ->> 'ok')::boolean, 'and publishes');
select is(
  (select jsonb_agg(i ->> 'name') from jsonb_array_elements(tests.live()) s,
    jsonb_array_elements(s -> 'items') i),
  '["Tiramisu"]', 'guests see what is left'
);
select is(
  (select count(*)::int from public.modifier_groups where restaurant_id = tests.uid('rest_a')), 0,
  'choices no dish has any more are gone'
);

-- ---------------------------------------------------------------------------------------------
-- A first menu, and what has to be right
-- ---------------------------------------------------------------------------------------------

select is(
  public.create_menu(tests.uid('rest_a'), tests.uid('menu_new'), ' Weekend   brunch '),
  jsonb_build_object('ok', true, 'menu_id', tests.uid('menu_new')), 'owner A starts a second menu'
);
select is(
  public.create_menu(tests.uid('rest_a'), tests.uid('menu_new'), 'Weekend brunch') ->> 'ok', 'true',
  'a retry finds it'
);
select is(
  public.create_menu(tests.uid('rest_a'), tests.uid('menu_new_2'), 'DINNER') ->> 'error',
  'name_taken', 'a live menu''s name is taken'
);
select is(public.publish_menu(tests.uid('menu_new'), true) ->> 'error', 'empty', 'an empty menu stays a draft');

-- As a menu import leaves it: an unsure dish with the AI's allergen, and one whose price was not read.
select tests.as_postgres();
insert into public.menu_sections (id, menu_id, restaurant_id, name)
values (tests.uid('brunch_section'), tests.uid('menu_new'), tests.uid('rest_a'), 'Eggs');
insert into public.menu_items (
  id, section_id, restaurant_id, name, base_price_cents, needs_review, ai_confidence, position
) values
  (tests.uid('brunch_eggs'), tests.uid('brunch_section'), tests.uid('rest_a'), 'Eggs', 1400, true, 0.5, 1),
  (tests.uid('brunch_toast'), tests.uid('brunch_section'), tests.uid('rest_a'), 'Toast', null, true, 0.2, 2);
insert into public.item_tags (item_id, tag_code, restaurant_id, status, source)
values (tests.uid('brunch_eggs'), 'egg', tests.uid('rest_a'), 'contains', 'ai'),
  (tests.uid('brunch_eggs'), 'dairy', tests.uid('rest_a'), 'contains', 'ai');

select tests.authenticate_as('owner_a');
select is(
  public.publish_menu(tests.uid('menu_new'), true),
  jsonb_build_object('ok', false, 'error', 'no_price', 'item_ids',
    jsonb_build_array(tests.uid('brunch_toast'))),
  'a dish without a price holds it back, and is named'
);
select is(
  public.save_menu_item(tests.uid('menu_new'), jsonb_build_object(
    'id', tests.uid('brunch_toast'), 'section_id', tests.uid('brunch_section'), 'name', 'Toast',
    'base_price_cents', 700)),
  '{"ok": true}', 'owner A gives it one'
);
select is(
  public.publish_menu(tests.uid('menu_new'), true),
  jsonb_build_object('ok', false, 'error', 'needs_review', 'item_ids',
    jsonb_build_array(tests.uid('brunch_eggs'))),
  'so does a dish nobody looked at'
);
select is(
  public.mark_dishes_reviewed(tests.uid('menu_new'), array[tests.uid('brunch_eggs')]),
  '{"ok": true}', 'owner A says it looks right'
);
select is(
  public.get_menu_preview(tests.uid('menu_new')) #>> '{menus,0,sections,0,items,0,allergens_unconfirmed}',
  'true', 'which confirms no allergen: a guest would be told to ask staff'
);
select is(
  public.save_menu_item(tests.uid('menu_new'), jsonb_build_object(
    'id', tests.uid('brunch_eggs'), 'section_id', tests.uid('brunch_section'), 'name', 'Eggs',
    'base_price_cents', 1400,
    'tags', '[{"code": "egg", "status": "contains", "confirmed": true},
      {"code": "dairy", "status": "contains", "confirmed": false}]'::jsonb)),
  '{"ok": true}', 'owner A confirms one of the two'
);
select is(
  (select jsonb_object_agg(tag_code, jsonb_build_array(source, confirmed_by = tests.uid('owner_a')))
   from public.item_tags where item_id = tests.uid('brunch_eggs')),
  '{"egg": ["ai", true], "dairy": ["ai", null]}', 'that one is confirmed by them, the other waits'
);
select is(
  public.publish_menu(tests.uid('menu_new'), true),
  jsonb_build_object('ok', true, 'menu_id', tests.uid('menu_new'), 'version', 1),
  'with the tick it goes live as it is'
);
select is(
  (select count(*)::int from public.item_tags
   where item_id = tests.uid('brunch_eggs') and confirmed_by = tests.uid('owner_a')),
  2, 'and the tick confirms what was waiting, as owner A'
);
select is(
  jsonb_array_length(public.get_published_menu('test-a') -> 'menus'), 2, 'guests see both menus'
);

-- ---------------------------------------------------------------------------------------------
-- Sold out
-- ---------------------------------------------------------------------------------------------

select tests.keep('draft', public.edit_menu(tests.uid('menu_new')));
select is(
  public.set_dish_availability((
    select i.id from public.menu_items i where i.origin_id = tests.uid('brunch_eggs')
  ), 'unavailable') ->> 'is_available',
  'false', 'marking a dish in the editor'
);
select is(
  (select is_available from public.menu_items where id = tests.uid('brunch_eggs')), false,
  'changes the live menu at once'
);
select ok(
  (
    select (u.until at time zone 'America/Toronto')::time = '05:00' and u.until > now()
      and u.until <= now() + interval '25 hours'
    from (
      select (public.set_dish_availability(tests.uid('brunch_eggs'), 'sold_out_today')
        ->> 'sold_out_until')::timestamptz as until
    ) u
  ),
  'sold out today ends at five the next morning, where the restaurant is'
);

-- ---------------------------------------------------------------------------------------------
-- Taking a menu down, and bringing it back
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_b');
select is(
  public.take_down_menu(tests.uid('menu_new')), '{"ok": false, "error": "not_found"}',
  'nobody takes down the menu of a restaurant that is not theirs'
);
select tests.authenticate_as('owner_a');
select is(
  public.save_menu_section(
    tests.draft_id(),
    jsonb_build_object('id', tests.uid('brunch_drinks'), 'name', 'Brunch drinks')
  ),
  '{"ok": true}', 'owner A is changing the brunch menu'
);
select is(
  public.take_down_menu(tests.uid('menu_new')),
  tests.kept('draft'),
  'and takes it down: what is left is the draft they were working on'
);
select is(
  jsonb_array_length(public.get_published_menu('test-a') -> 'menus'), 1,
  'guests see the other menu only'
);
select is(
  (select jsonb_build_array(g.live_menu_id, g.draft_menu_id, g.items)
   from public.get_managed_menus(tests.uid('rest_a')) g
   where g.draft_menu_id = tests.draft_id()),
  jsonb_build_array(null, tests.kept('draft') ->> 'menu_id', 2), 'the owner has it as a menu that is not live'
);
select is(
  (select jsonb_agg(s ->> 'name')
   from jsonb_array_elements(public.get_draft_menu(tests.draft_id()) -> 'sections') s),
  '["Eggs", "Brunch drinks"]', 'with every change they made'
);
select is(
  public.take_down_menu(tests.uid('menu_new')), '{"ok": false, "error": "not_found"}',
  'a menu that is not live cannot be taken down'
);
select is(
  public.publish_menu(tests.draft_id(), true) ->> 'menu_id', tests.kept('draft') ->> 'menu_id',
  'publishing it again makes it live'
);
select is(
  jsonb_array_length(public.get_published_menu('test-a') -> 'menus'), 2, 'and guests see it again'
);
select lives_ok(
  format(
    'insert into public.availability_windows (id, restaurant_id, name, days, start_time, end_time)
     values (%L, %L, ''Late'', ''{5,6}'', ''22:00'', ''02:00'')',
    tests.uid('window_late'), tests.uid('rest_a')
  ),
  'a serving time takes the id the page made for it'
);

select tests.as_postgres();
select * from finish();
rollback;
