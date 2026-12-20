-- Importing a menu: who may start one and how often, that one server at a time reads it and the next
-- goes on where it stopped, that what was read becomes drafts whose doubts and tags wait for the
-- owner, and that old files are let go.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(72);

create function tests.files(p_count int)
returns jsonb
language sql
as $$
  select jsonb_agg(jsonb_build_object('name', 'Menu ' || n || '.pdf', 'type', 'pdf') order by n)
  from generate_series(1, p_count) n
$$;
create function tests.start(p_import text, p_files jsonb default tests.files(1))
returns jsonb
language sql
as $$ select public.start_menu_import(tests.uid('rest_a'), tests.uid(p_import), p_files) $$;
create function tests.progress(p_import text)
returns jsonb
language sql
as $$ select public.get_menu_import(tests.uid(p_import)) $$;
create function tests.part(p_kind text, p_position int, p_changes jsonb default '{}')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'file_group', 0, 'kind', p_kind, 'position', p_position, 'sections', '[]'::jsonb,
    'task', '{}'::jsonb, 'status', 'waiting', 'attempts', 0, 'answer', null, 'error', null,
    'model', null, 'input_tokens', 0, 'cache_read_tokens', 0, 'cache_write_tokens', 0,
    'output_tokens', 0
  ) || p_changes
$$;
-- What a reader writes: one menu with a choice, and three dishes, one of them in doubt.
create function tests.result(p_name text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'notes', jsonb_build_array('The prices on page 2 are blurred.'),
    'menus', jsonb_build_array(jsonb_build_object(
      'id', tests.uid('new_menu_' || p_name), 'name', p_name,
      'choices', jsonb_build_array(jsonb_build_object(
        'id', tests.uid('new_choice_' || p_name), 'name', 'Crust', 'min_select', 1, 'max_select', 1,
        'options', jsonb_build_array(
          jsonb_build_object('id', tests.uid('new_thin_' || p_name), 'name', 'Thin', 'price_delta_cents', 0),
          jsonb_build_object('id', tests.uid('new_thick_' || p_name), 'name', 'Thick', 'price_delta_cents', 200)
        )
      )),
      'sections', jsonb_build_array(
        jsonb_build_object(
          'id', tests.uid('new_pizze_' || p_name), 'name', 'Pizze', 'description', 'Wood-fired',
          'items', jsonb_build_array(
            jsonb_build_object(
              'id', tests.uid('new_margherita_' || p_name), 'name', 'Margherita',
              'description', 'Tomato and basil', 'base_price_cents', 1800, 'variants', '[]'::jsonb,
              'choice_ids', jsonb_build_array(tests.uid('new_choice_' || p_name)),
              'tags', jsonb_build_array(
                jsonb_build_object('code', 'dairy', 'status', 'contains', 'confirmed', true),
                jsonb_build_object('code', 'vegetarian', 'status', 'contains')
              ),
              'badges', jsonb_build_array('popular'), 'extras', '{"portion": "12 inch"}'::jsonb,
              'ai_confidence', 1, 'review_reasons', '[]'::jsonb
            ),
            jsonb_build_object(
              'id', tests.uid('new_diavola_' || p_name), 'name', 'Diavola', 'description', null,
              'base_price_cents', null, 'variants', '[]'::jsonb, 'choice_ids', '[]'::jsonb,
              'tags', '[]'::jsonb, 'badges', '[]'::jsonb, 'extras', '{}'::jsonb,
              'ai_confidence', 0.5, 'review_reasons', '["price", "twice"]'::jsonb
            )
          )
        ),
        jsonb_build_object(
          'id', tests.uid('new_drinks_' || p_name), 'name', 'Drinks', 'description', null,
          'items', jsonb_build_array(jsonb_build_object(
            'id', tests.uid('new_wine_' || p_name), 'name', 'House red', 'description', null,
            'base_price_cents', null,
            'variants', jsonb_build_array(
              jsonb_build_object('id', tests.uid('new_glass_' || p_name), 'name', 'Glass', 'price_cents', 900),
              jsonb_build_object('id', tests.uid('new_bottle_' || p_name), 'name', 'Bottle', 'price_cents', 3600)
            ),
            'choice_ids', '[]'::jsonb, 'tags', '[]'::jsonb, 'badges', '[]'::jsonb,
            'extras', '{}'::jsonb, 'ai_confidence', 1, 'review_reasons', '[]'::jsonb
          ))
        )
      )
    ))
  )
$$;
-- How an import stands, and the drafts it left.
create function tests.progress_status(p_import text)
returns jsonb
language sql
security definer
as $$
  select jsonb_build_array(i.status, (select count(*) from public.menus m where m.source_import_id = i.id))
  from public.menu_imports i where i.id = tests.uid(p_import)
$$;
-- A dish of a draft, as the editor has it.
create function tests.draft_dish(p_menu text, p_dish text)
returns jsonb
language sql
as $$
  select d
  from jsonb_array_elements(public.get_draft_menu(tests.uid(p_menu)) -> 'sections') s,
    jsonb_array_elements(s -> 'items') d
  where d ->> 'id' = tests.uid(p_dish)::text
$$;

-- ---------------------------------------------------------------------------------------------
-- Where the files go
-- ---------------------------------------------------------------------------------------------

select is(
  (select public from storage.buckets where id = 'menu-imports'), false,
  'the files of an import are not public'
);
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'storage' and (qual ~ 'menu-imports' or with_check ~ 'menu-imports')),
  0, 'and no one signed in gets at them: the server gives an address for each upload'
);

-- ---------------------------------------------------------------------------------------------
-- Starting
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  tests.start('imp_1', '[{"name": " Dinner menu.pdf ", "type": "pdf"}, {"name": "IMG_1.HEIC", "type": "heic"}]'),
  jsonb_build_object('ok', true, 'files', jsonb_build_array(
    tests.uid('rest_a') || '/' || tests.uid('imp_1') || '/1.pdf',
    tests.uid('rest_a') || '/' || tests.uid('imp_1') || '/2.heic'
  )),
  'an owner is told where each file goes, in the restaurant''s own folder'
);
select is(
  tests.start('imp_1', tests.files(5)) -> 'files' ->> 1,
  tests.uid('rest_a') || '/' || tests.uid('imp_1') || '/2.heic',
  'asking again with the same id answers the same'
);
select is(
  tests.progress('imp_1') - 'id' - 'restaurant_id',
  '{"status": "queued", "error": null, "file_names": ["Dinner menu.pdf", "IMG_1.HEIC"], "notes": [],
    "waiting": true, "can_retry": false, "sections": [], "menus": []}'::jsonb,
  'it waits to be read'
);
select is(
  (select created_by from public.menu_imports where id = tests.uid('imp_1')), tests.uid('owner_a'),
  'it says who started it'
);

select throws_ok(
  $$ select tests.start('imp_bad', '[]') $$, '22023', null, 'an import has files'
);
select throws_ok(
  $$ select tests.start('imp_bad', tests.files(11)) $$, '22023', null, 'ten files at most'
);
select throws_ok(
  $$ select tests.start('imp_bad', '[{"name": "menu.exe", "type": "exe"}]') $$, '22023', null,
  'only files a menu comes in'
);
select throws_ok(
  $$ select tests.start('imp_bad', '[{"name": "", "type": "pdf"}]') $$, '22023', null,
  'a file has a name'
);
select throws_ok(
  $$ insert into public.menu_imports (restaurant_id, files)
     values (tests.uid('rest_a'), array['elsewhere/menu.pdf']) $$,
  '42501', null, 'an import is not written directly, where nothing counts it'
);

select tests.authenticate_as('manager_a');
select is(tests.start('imp_2') ->> 'ok', 'true', 'a manager may import too');
select isnt(tests.progress('imp_1'), null, 'and sees the owner''s import');

select tests.authenticate_as('owner_b');
select throws_ok(
  $$ select tests.start('imp_bad') $$, '42501', null, 'another restaurant''s owner may not'
);
select is(tests.progress('imp_1'), null, 'nor see how it is doing');
select is(
  public.retry_menu_import(tests.uid('imp_1')), '{"ok": false, "error": "not_found"}'::jsonb,
  'nor read it again'
);
select tests.authenticate_as('guest_g');
select throws_ok($$ select tests.start('imp_bad') $$, '42501', null, 'a guest may not');
select tests.authenticate_as_anonymous('owner_a');
select throws_ok(
  $$ select tests.start('imp_bad') $$, '42501', null, 'nor an anonymous session, whoever it says it is'
);
select is(tests.progress('imp_1'), null, 'which sees nothing either');
select tests.as_anon();
select throws_ok(
  $$ select public.get_menu_import(tests.uid('imp_1')) $$, '42501', null, 'nor anyone signed out'
);

-- The reader's side belongs to the server.
select tests.authenticate_as('owner_a');
select throws_ok(
  $$ select public.lease_menu_import(tests.uid('imp_1')) $$, '42501', null,
  'an owner does not read an import themselves'
);
select throws_ok(
  $$ select public.finish_menu_import(tests.uid('imp_1'), tests.result('Dinner'), 'x', 0, 0) $$,
  '42501', null, 'nor write its result'
);
select throws_ok(
  'select * from public.menu_import_parts', '42501', null, 'nor see what was asked of Claude'
);

-- ---------------------------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------------------------

select tests.as_service();
select is(
  public.lease_menu_import(tests.uid('imp_1')) - 'created_at',
  jsonb_build_object(
    'id', tests.uid('imp_1'), 'restaurant_id', tests.uid('rest_a'), 'restaurant_name', 'Test Kitchen A',
    'currency', 'CAD', 'file_names', '["Dinner menu.pdf", "IMG_1.HEIC"]'::jsonb,
    'files', jsonb_build_array(
      tests.uid('rest_a') || '/' || tests.uid('imp_1') || '/1.pdf',
      tests.uid('rest_a') || '/' || tests.uid('imp_1') || '/2.heic'
    ),
    'parts', '[]'::jsonb
  ),
  'the server takes the import'
);
select is(public.lease_menu_import(tests.uid('imp_1')), null, 'a second server does not get it');
select is(public.lease_menu_import(tests.uid('nothing')), null, 'nor one that does not exist');
select is(public.hold_menu_import(tests.uid('imp_1')), true, 'the first keeps it');

select lives_ok(
  $$ select public.save_menu_import_parts(tests.uid('imp_1'), jsonb_build_array(
       tests.part('outline', 0, '{"status": "read", "attempts": 1, "answer": {"sections": []}, "model": "m",
         "input_tokens": 100, "cache_write_tokens": 4000, "output_tokens": 300}'),
       tests.part('dishes', 0, '{"sections": ["Antipasti", "Pizze"], "task": {"pages": [1]}}'),
       tests.part('dishes', 1, '{"sections": ["Drinks"]}')
     )) $$,
  'it keeps what it asked'
);
select public.save_menu_import_parts(tests.uid('imp_1'), jsonb_build_array(
  tests.part('dishes', 0, '{"sections": ["Antipasti", "Pizze"], "status": "read", "attempts": 1,
    "answer": {"dishes": 12}, "cache_read_tokens": 4000, "output_tokens": 2000}')
));
select public.save_menu_import_parts(tests.uid('imp_1'), jsonb_build_array(
  tests.part('dishes', 0, '{"sections": ["Pizze"], "status": "failed", "error": "late"}')
));

select tests.authenticate_as('owner_a');
select is(
  tests.progress('imp_1') -> 'sections',
  '[{"name": "Antipasti", "read": true}, {"name": "Pizze", "read": true}, {"name": "Drinks", "read": false}]',
  'the owner sees the sections as they are read, and one that was read stays read'
);
select is(tests.progress('imp_1') ->> 'status', 'processing', 'it is being read');
select is(tests.progress('imp_1') ->> 'waiting', 'false', 'and nobody else needs to');

-- The server stops halfway.
select tests.as_postgres();
update public.menu_imports set lease_until = now() - interval '1 second' where id = tests.uid('imp_1');
select tests.authenticate_as('owner_a');
select is(tests.progress('imp_1') ->> 'waiting', 'true', 'an import its server left waits for another');
select tests.as_service();
select is(
  (select jsonb_agg(jsonb_build_array(p ->> 'kind', p ->> 'position', p ->> 'status'))
   from jsonb_array_elements(public.lease_menu_import(tests.uid('imp_1')) -> 'parts') p),
  '[["outline", "0", "read"], ["dishes", "0", "read"], ["dishes", "1", "waiting"]]'::jsonb,
  'which gets what was read already'
);
select public.release_menu_import(tests.uid('imp_1'));
select isnt(
  public.lease_menu_import(tests.uid('imp_1')), null, 'a server that is out of time lets the next go on at once'
);

-- ---------------------------------------------------------------------------------------------
-- The drafts
-- ---------------------------------------------------------------------------------------------

-- Restaurant A has a live "Dinner" and a draft of the same name already.
select is(
  public.finish_menu_import(tests.uid('imp_1'), tests.result('Dinner'), 'the-model', 42, 95000),
  jsonb_build_array(tests.uid('new_menu_Dinner')), 'what was read becomes a draft'
);
select is(
  public.finish_menu_import(tests.uid('imp_1'), tests.result('Dinner'), 'the-model', 42, 95000), null,
  'once'
);
select is(public.lease_menu_import(tests.uid('imp_1')), null, 'and nobody reads it again');
select is(public.hold_menu_import(tests.uid('imp_1')), false, 'a reader that comes late is told so');

select tests.as_postgres();
select is(
  (select jsonb_build_array(status, model, cost_cents, duration_ms, input_tokens, output_tokens, error)
   from public.menu_imports where id = tests.uid('imp_1')),
  '["needs_review", "the-model", 42, 95000, 8100, 2300, null]'::jsonb,
  'the import keeps what it cost'
);
select is(
  (select count(*)::int from public.menu_import_parts where import_id = tests.uid('imp_1')), 0,
  'and nothing of the reading'
);

select tests.authenticate_as('owner_a');
select is(
  tests.progress('imp_1') - 'id' - 'restaurant_id' - 'file_names',
  jsonb_build_object(
    'status', 'needs_review', 'error', null, 'waiting', false, 'can_retry', false,
    'sections', '[]'::jsonb, 'notes', '["The prices on page 2 are blurred."]'::jsonb,
    'menus', jsonb_build_array(jsonb_build_object(
      'id', tests.uid('new_menu_Dinner'), 'name', 'Dinner 2', 'items', 3, 'needs_review', 1
    ))
  ),
  'the owner gets the draft, named apart from the menu there is, and how much of it to check'
);
select is(
  (select jsonb_build_array(d ->> 'import_id', d ->> 'live_menu_id',
     d #>> '{sections,0,name}', d #>> '{sections,0,description}', d #>> '{sections,1,name}')
   from public.get_draft_menu(tests.uid('new_menu_Dinner')) d),
  jsonb_build_array(tests.uid('imp_1'), null, 'Pizze', 'Wood-fired', 'Drinks'),
  'its sections are in order, and it says which import it came from'
);
select is(
  tests.draft_dish('new_menu_Dinner', 'new_margherita_Dinner')
    - 'id' - 'live_item_id' - 'photo_path' - 'is_available' - 'sold_out_until' - 'choice_ids' - 'variants',
  '{"name": "Margherita", "description": "Tomato and basil", "base_price_cents": 1800,
    "badges": ["popular"], "extras": {"portion": "12 inch"}, "needs_review": false,
    "review_reasons": [], "ai_confidence": 1, "tags": [
      {"code": "dairy", "kind": "allergen", "status": "contains", "source": "ai", "confirmed": false},
      {"code": "vegetarian", "kind": "diet", "status": "contains", "source": "ai", "confirmed": false}
    ]}'::jsonb,
  'a dish that reads well needs no look, but its tags are only suggestions, whatever the reader says'
);
select is(
  tests.draft_dish('new_menu_Dinner', 'new_margherita_Dinner') -> 'choice_ids',
  jsonb_build_array(tests.uid('new_choice_Dinner')), 'it has its choices'
);
select is(
  (select jsonb_agg(jsonb_build_array(o ->> 'name', o -> 'price_delta_cents'))
   from jsonb_array_elements(
     public.get_draft_menu(tests.uid('new_menu_Dinner')) #> '{choices,0,options}') o),
  '[["Thin", 0], ["Thick", 200]]'::jsonb, 'with their options in order'
);
select is(
  tests.draft_dish('new_menu_Dinner', 'new_diavola_Dinner') -> 'review_reasons', '["price", "twice"]'::jsonb,
  'a dish in doubt says what to look at'
);
select is(
  (select jsonb_agg(jsonb_build_array(v ->> 'name', v -> 'price_cents', v -> 'is_default'))
   from jsonb_array_elements(tests.draft_dish('new_menu_Dinner', 'new_wine_Dinner') -> 'variants') v),
  '[["Glass", 900, true], ["Bottle", 3600, false]]'::jsonb, 'the first size is the one chosen'
);

select is(
  public.publish_menu(tests.uid('new_menu_Dinner'), true) ->> 'error', 'no_price',
  'it is not published with a price missing'
);
select is(
  public.mark_dishes_reviewed(tests.uid('new_menu_Dinner'), array[tests.uid('new_diavola_Dinner')]),
  '{"ok": true}'::jsonb, 'the owner looks at the dish'
);
select is(
  tests.draft_dish('new_menu_Dinner', 'new_diavola_Dinner') -> 'review_reasons', '[]'::jsonb,
  'and it has no more reasons'
);
select is(
  public.get_menu_preview(tests.uid('new_menu_Dinner')) #> '{menus,0,sections,0,items,0}'
    @> '{"tags": [], "allergens_unconfirmed": true}'::jsonb,
  true, 'guests are told to ask the staff until the tags are confirmed'
);

-- A menu with nothing in doubt.
select tests.start('imp_clean');
select tests.as_service();
select public.lease_menu_import(tests.uid('imp_clean'));
select public.finish_menu_import(
  tests.uid('imp_clean'),
  jsonb_set(tests.result('Patio'), '{menus,0,sections,0,items,1,review_reasons}', '[]'), 'the-model', 1, 1
);
select tests.authenticate_as('owner_a');
select is(tests.progress('imp_clean') ->> 'status', 'done', 'an import with nothing in doubt is done');
select is(tests.progress('imp_clean') #>> '{menus,0,name}', 'Patio', 'a name nobody has stays as it is');

-- ---------------------------------------------------------------------------------------------
-- When it goes wrong
-- ---------------------------------------------------------------------------------------------

select tests.as_service();
select public.lease_menu_import(tests.uid('imp_2'));
select public.save_menu_import_parts(tests.uid('imp_2'), jsonb_build_array(
  tests.part('outline', 0, '{"status": "read", "answer": {"sections": []}}'),
  tests.part('dishes', 0, '{"sections": ["Pizze"], "status": "failed", "attempts": 3, "error": "busy"}')
));
select public.fail_menu_import(tests.uid('imp_2'), 'busy', 'the-model', 3, 1000);
select tests.authenticate_as('owner_a');
select is(
  tests.progress('imp_2') @> '{"status": "failed", "error": "busy", "can_retry": true, "waiting": false}'::jsonb,
  true, 'a failed import says why, and can be tried again'
);
select is(
  public.retry_menu_import(tests.uid('imp_1')), '{"ok": false, "error": "not_found"}'::jsonb,
  'one that worked cannot'
);
select is(public.retry_menu_import(tests.uid('imp_2')), '{"ok": true}'::jsonb, 'the owner tries again');
select is(public.retry_menu_import(tests.uid('imp_2')), '{"ok": true}'::jsonb, 'twice is once');
select is(
  tests.progress('imp_2') @> '{"status": "queued", "error": null, "waiting": true, "sections": []}'::jsonb,
  true, 'and it waits to be read'
);
select tests.as_service();
select is(
  jsonb_array_length(public.lease_menu_import(tests.uid('imp_2')) -> 'parts'), 1,
  'from what was read the first time'
);
select throws_ok(
  $$ select public.finish_menu_import(
       tests.uid('imp_2'),
       jsonb_set(tests.result('Brunch'), '{menus,0,sections,0,items,0,tags,0,code}', '"nothing"'),
       'the-model', 1, 1
     ) $$,
  '23503', null, 'a result that does not fit is refused'
);
select is(
  tests.progress_status('imp_2'), '["processing", 0]'::jsonb, 'whole: no half of a menu is left'
);

select tests.as_postgres();
update public.menu_imports set lease_until = null, runs = 5 where id = tests.uid('imp_2');
select tests.as_service();
select is(
  public.lease_menu_import(tests.uid('imp_2')), null, 'servers that keep stopping do not go on for ever'
);
select tests.as_postgres();
select is(
  (select jsonb_build_array(status, error) from public.menu_imports where id = tests.uid('imp_2')),
  '["failed", "unreadable"]'::jsonb, 'it failed'
);
update public.menu_imports set retries = 3 where id = tests.uid('imp_2');
select tests.authenticate_as('owner_a');
select is(
  public.retry_menu_import(tests.uid('imp_2')), '{"ok": false, "error": "too_many"}'::jsonb,
  'nor do owners'
);

-- ---------------------------------------------------------------------------------------------
-- How many
-- ---------------------------------------------------------------------------------------------

-- The helpers made one, and this file three.
select is(
  (select array_agg(tests.start('more_' || n) ->> 'ok' order by n) from generate_series(1, 6) n),
  array['true', 'true', 'true', 'true', 'true', 'true'], 'a restaurant imports ten times a day'
);
select is(tests.start('one_more'), '{"ok": false, "error": "daily_limit"}'::jsonb, 'and not more');
select is(tests.start('more_1') ->> 'ok', 'true', 'asking again for one that started is not another');
select tests.as_postgres();
update public.menu_imports set created_at = now() - interval '25 hours'
where restaurant_id = tests.uid('rest_a');
insert into public.menu_imports (restaurant_id, files)
select tests.uid('rest_b'), array['x'] from generate_series(1, 39);
select tests.authenticate_as('owner_a');
select is(tests.start('one_more'), '{"ok": false, "error": "busy"}'::jsonb, 'all restaurants together have a limit too');
select tests.as_postgres();
delete from public.menu_imports where restaurant_id = tests.uid('rest_b');
insert into public.menus (restaurant_id, name)
select tests.uid('rest_a'), 'Menu ' || n from generate_series(1, 8) n;
select tests.authenticate_as('owner_a');
select is(tests.start('one_more'), '{"ok": false, "error": "too_many"}'::jsonb, 'a restaurant with ten menus has no room');

-- ---------------------------------------------------------------------------------------------
-- Old files
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.menu_imports set created_at = now() - interval '31 days'
where id in (tests.uid('imp_1'), tests.uid('more_1'));
select tests.as_service();
select results_eq(
  'select import_id, cardinality(files) from public.old_menu_import_files() order by 2',
  $$ values (tests.uid('more_1'), 1), (tests.uid('imp_1'), 2) $$,
  'after 30 days the files of an import are to be deleted'
);
select public.forget_menu_import_files(array[tests.uid('imp_1'), tests.uid('more_1'), tests.uid('more_2')]);
select is_empty('select * from public.old_menu_import_files()', 'and then they are gone');
select tests.as_postgres();
select is(
  (select jsonb_object_agg(x.name, jsonb_build_array(i.status, i.files_deleted_at is not null))
   from unnest(array['imp_1', 'more_1', 'more_2']) x (name)
   join public.menu_imports i on i.id = tests.uid(x.name)),
  '{"imp_1": ["needs_review", true], "more_1": ["failed", true], "more_2": ["queued", false]}'::jsonb,
  'one that nobody ever read is over, and a newer one keeps its files'
);

select * from finish();
rollback;
