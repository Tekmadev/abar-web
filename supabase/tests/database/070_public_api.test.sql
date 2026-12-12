-- What diners can read without signing in: the restaurant profile and the published menu of
-- live restaurants, with confirmed tags only. Plus the shared helpers behind the rules.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(30);

-- ---------------------------------------------------------------------------------------------
-- get_restaurant_profile
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select is(
  (select name from public.get_restaurant_profile('test-a')),
  'Test Kitchen A', 'anon reads a live restaurant''s profile'
);
select is(
  (select name from public.get_restaurant_profile('TEST-A')),
  'Test Kitchen A', 'the slug is not case-sensitive'
);
select is(
  (select welcome_offer ->> 'title' from public.get_restaurant_profile('test-a')),
  'Welcome gift', 'the profile carries the active welcome offer'
);
select is(
  (select count(*)::int from public.get_restaurant_profile('test-d')),
  0, 'a draft restaurant is invisible to anon'
);
select is(
  (select count(*)::int from public.get_restaurant_profile('no-such-place')),
  0, 'an unknown slug returns nothing'
);
select throws_ok(
  $$select * from public.restaurants$$,
  '42501', null, 'anon still cannot read the restaurants table'
);

select tests.authenticate_as('stranger');
select is(
  (select count(*)::int from public.get_restaurant_profile('test-d')),
  0, 'a draft restaurant is invisible to other signed-in people'
);

select tests.authenticate_as('owner_d');
select is(
  (select status::text from public.get_restaurant_profile('test-d')),
  'draft', 'the owner previews their draft restaurant'
);

select tests.as_postgres();
update public.restaurants set status = 'paused' where id = tests.uid('rest_b');
update public.offers set active = false where id = tests.uid('offer_a');

select tests.as_anon();
select is(
  (select status::text from public.get_restaurant_profile('test-b')),
  'paused', 'a paused restaurant still shows its profile, marked paused'
);
select is(
  (select welcome_offer from public.get_restaurant_profile('test-a')),
  null, 'no welcome offer once it is turned off'
);

-- ---------------------------------------------------------------------------------------------
-- get_published_menu
-- ---------------------------------------------------------------------------------------------

select is(
  jsonb_array_length(public.get_published_menu('test-a') -> 'menus'),
  1, 'only the published menu is returned, never the draft'
);
select is(
  public.get_published_menu('test-a') #>> '{menus,0,id}',
  tests.uid('menu_a_published')::text, 'it is the published copy'
);
select is(
  public.get_published_menu('test-a') #> '{menus,0,sections,0,items,0,tags}',
  '[{"code": "vegetarian", "kind": "diet", "status": "contains"}]'::jsonb,
  'only confirmed tags reach diners'
);
select is(
  public.get_published_menu('test-a') #> '{menus,0,sections,0,items,0,allergens_unconfirmed}',
  'true'::jsonb, 'an unconfirmed allergen tag is flagged so diners see "Ask staff"'
);
select is(
  jsonb_array_length(public.get_published_menu('test-a') #> '{menus,0,sections,0,items,0,variants}'),
  2, 'variants are included'
);
select is(
  public.get_published_menu('test-a') #>> '{menus,0,sections,0,items,0,variants,0,name}',
  'Half', 'variants are in their set order'
);
select is(
  jsonb_array_length(
    public.get_published_menu('test-a') #> '{menus,0,sections,0,items,0,modifier_groups,0,options}'
  ),
  2, 'modifier groups come with their options'
);
select is(
  public.get_published_menu('test-a') #> '{menus,0,sections,0,availability}',
  '{"name": "Lunch", "days": [1, 2, 3, 4, 5], "start_time": "11:00", "end_time": "15:00"}'::jsonb,
  'section availability is included'
);
select is(
  public.get_published_menu('test-d'), null, 'a draft restaurant''s menu is invisible to anon'
);
select ok(
  not (public.get_published_menu('test-a')::text like '%pin_hash%'
    or public.get_published_menu('test-a')::text like '%confirmed_by%'
    or public.get_published_menu('test-a')::text like '%ai_confidence%'),
  'the menu carries no internal columns'
);

select tests.as_postgres();
update public.item_tags set confirmed_at = now(), confirmed_by = tests.uid('owner_a')
where item_id = tests.uid('item_a_published') and tag_code = 'gluten';

select tests.as_anon();
select is(
  public.get_published_menu('test-a') #> '{menus,0,sections,0,items,0,allergens_unconfirmed}',
  'false'::jsonb, 'once every allergen tag is confirmed the flag clears'
);
select throws_ok(
  $$select private.is_member(tests.uid('rest_a'))$$,
  '42501', null, 'anon cannot call private helpers'
);

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(private.has_feature(tests.uid('rest_a'), 'ai_menu_chat'), 'every restaurant has every feature in the MVP');
select throws_ok(
  $$select private.has_feature(tests.uid('rest_a'), 'teleport')$$,
  '22023', 'Unknown feature: teleport', 'an unknown feature is a programming error'
);
select ok(
  (select bool_and(private.random_code(6) ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$')
   from generate_series(1, 200)),
  'random codes use only the unambiguous alphabet'
);
select is(
  (select count(distinct private.random_code(6))::int from generate_series(1, 200)),
  200, 'random codes do not repeat in practice'
);
select ok(private.is_e164('+14165550101') and not private.is_e164('4165550101'), 'E.164 phone check');
select ok(private.is_valid_slug('bella-casa') and not private.is_valid_slug('Bella Casa'), 'slug check');
select ok(
  private.is_valid_timezone('America/Toronto') and not private.is_valid_timezone('Mars/Olympus'),
  'time zone check'
);
select throws_ok(
  $$update public.restaurants set external_order_url = null, ordering_mode = 'loyalty_only'
    where id = tests.uid('rest_a')$$,
  '23514', null, 'loyalty-only restaurants need an external order link'
);

select * from finish();
rollback;
