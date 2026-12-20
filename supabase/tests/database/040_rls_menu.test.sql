-- Menus: members rename and delete drafts, take dishes and sections out of them and place a
-- dish's photo. Everything else goes through the editor's functions (270_menu_drafts), so it is
-- refused here, and the published menu is out of reach. What the tables check holds for server
-- code too. Other restaurants and guests are denied.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(41);

-- ---------------------------------------------------------------------------------------------
-- menus
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_a'), 'Brunch')$$,
  '42501', null, 'menus are made through create_menu'
);
select throws_ok(
  $$insert into public.menus (restaurant_id, name, status) values (tests.uid('rest_a'), 'Late', 'published')$$,
  '42501', null, 'a client cannot create a published menu'
);
select throws_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_b'), 'Brunch')$$,
  '42501', null, 'owner A cannot create a menu for restaurant B'
);
select is(
  tests.rows($$update public.menus set name = 'Supper' where id = tests.uid('menu_a_published')$$),
  0, 'the published menu cannot be renamed'
);
select is(
  tests.rows($$delete from public.menus where id = tests.uid('menu_a_published')$$),
  0, 'the published menu cannot be deleted'
);
select is(
  tests.rows($$update public.menus set name = 'Evening' where id = tests.uid('menu_a_draft')$$),
  1, 'owner A renames the draft menu'
);
select throws_ok(
  $$update public.menus set position = 2 where id = tests.uid('menu_a_draft')$$,
  '42501', null, 'only the name of a draft is changed directly'
);

select tests.as_service();
select lives_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_a'), 'Brunch')$$,
  'server code creates a menu'
);
select is(
  (select status::text from public.menus where restaurant_id = tests.uid('rest_a') and name = 'Brunch'),
  'draft', 'a new menu is always a draft'
);
select throws_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_a'), 'brunch')$$,
  '23505', null, 'one draft per menu name'
);
select tests.authenticate_as('owner_a');

-- ---------------------------------------------------------------------------------------------
-- The live menu guard
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$update public.menu_items set name = 'Spaghetti Deluxe' where id = tests.uid('item_a_published')$$,
  '42501', null, 'a published item cannot be renamed'
);
select throws_ok(
  $$update public.menu_items set photo_path = tests.uid('rest_a') || '/items/swapped.webp'
    where id = tests.uid('item_a_published')$$,
  '42501', 'Published menus are read-only. Edit the draft and publish it.',
  'a published item keeps its photo'
);
select throws_ok(
  $$update public.menu_items set base_price_cents = 1 where id = tests.uid('item_a_published')$$,
  '42501', null, 'a published price cannot change'
);
select throws_ok(
  $$update public.menu_items set sold_out_until = now() + interval '6 hours'
    where id = tests.uid('item_a_published')$$,
  '42501', null, 'a dish is sold out through set_dish_availability'
);
select throws_ok(
  $$update public.menu_items set is_available = false where id = tests.uid('item_a_published')$$,
  '42501', null, 'a dish is taken off today''s menu through set_dish_availability'
);
select throws_ok(
  $$insert into public.menu_sections (menu_id, restaurant_id, name)
    values (tests.uid('menu_a_published'), tests.uid('rest_a'), 'Sneaky')$$,
  '42501', null, 'no new section in a published menu'
);
select throws_ok(
  $$delete from public.menu_items where id = tests.uid('item_a_published')$$,
  '42501', null, 'a published item cannot be deleted'
);
select throws_ok(
  $$update public.item_variants set price_cents = 1 where id = tests.uid('variant_a_published_full')$$,
  '42501', null, 'a published variant price cannot change'
);
select throws_ok(
  $$delete from public.item_modifier_groups where item_id = tests.uid('item_a_published')$$,
  '42501', null, 'published modifier links cannot change'
);
select throws_ok(
  $$update public.menu_items set section_id = tests.uid('section_a_published')
    where id = tests.uid('item_a_draft')$$,
  '42501', null, 'a draft item cannot be moved into the published menu'
);
select throws_ok(
  $$update public.menu_items set section_id = tests.uid('section_a_draft')
    where id = tests.uid('item_a_published')$$,
  '42501', null, 'a published item cannot be moved out of the published menu'
);
select throws_ok(
  $$update public.menu_items set name = 'Spaghetti al pomodoro', base_price_cents = 1900
    where id = tests.uid('item_a_draft')$$,
  '42501', null, 'a dish of a draft is edited through save_menu_item'
);
select is(
  tests.rows($$update public.menu_items set photo_path = tests.uid('rest_a') || '/items/new.webp'
    where id = tests.uid('item_a_draft')$$),
  1, 'owner A puts a photo on a dish of a draft'
);
select throws_ok(
  $$insert into public.menu_sections (menu_id, restaurant_id, name)
    values (tests.uid('menu_a_draft'), tests.uid('rest_a'), 'Desserts')$$,
  '42501', null, 'a section is added through save_menu_section'
);
select throws_ok(
  $$insert into public.item_modifier_groups (item_id, group_id, restaurant_id)
    values (tests.uid('item_a_draft'), tests.uid('group_b'), tests.uid('rest_a'))$$,
  '42501', null, 'a client cannot put choices on a dish directly, another restaurant''s least of all'
);
select throws_ok(
  $$update public.item_variants set price_cents = 1 where id = tests.uid('variant_a_draft_full')$$,
  '42501', null, 'the sizes of a dish are saved with the dish'
);
select throws_ok(
  $$delete from public.availability_windows where restaurant_id = tests.uid('rest_a')$$,
  '42501', null, 'serving times are not deleted directly'
);

select tests.as_service();
select throws_ok(
  $$insert into public.menu_sections (menu_id, restaurant_id, name)
    values (tests.uid('menu_a_draft'), tests.uid('rest_b'), 'Cross')$$,
  '23503', null, 'a section cannot claim another restaurant, not even from server code'
);

-- ---------------------------------------------------------------------------------------------
-- Variants: exactly one default
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$update public.item_variants set is_default = true where id = tests.uid('variant_a_draft_half')$$,
  '23505', null, 'an item cannot have two default variants'
);
set constraints all immediate;
select throws_ok(
  $$update public.item_variants set is_default = false where id = tests.uid('variant_a_draft_full')$$,
  '23514', 'An item with variants needs exactly one default variant',
  'an item with variants cannot have no default'
);
set constraints all deferred;

-- ---------------------------------------------------------------------------------------------
-- Allergen and diet tags
-- ---------------------------------------------------------------------------------------------

-- save_menu_item confirms and stamps them, as the person who saves (270_menu_drafts).
select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.item_tags set confirmed_at = now()
    where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'$$,
  '42501', null, 'an allergen tag is not confirmed directly'
);
select throws_ok(
  $$insert into public.item_tags (item_id, tag_code, restaurant_id, status)
    values (tests.uid('item_a_draft'), 'dairy', tests.uid('rest_a'), 'may_contain')$$,
  '42501', null, 'an allergen tag is not added directly'
);
select throws_ok(
  $$delete from public.item_tags where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'$$,
  '42501', null, 'an allergen tag is not removed directly'
);
select throws_ok(
  $$update public.item_tags set confirmed_by = tests.uid('owner_b')
    where item_id = tests.uid('item_a_draft')$$,
  '42501', null, 'a client cannot say someone else confirmed a tag'
);

select tests.as_service();
select is(
  tests.rows($$update public.item_tags set status = 'may_contain'
    where item_id = tests.uid('item_a_draft') and tag_code = 'vegetarian'$$),
  1, 'server code (a re-import) changes a tag'
);
select ok(
  (select confirmed_at is null and confirmed_by is null from public.item_tags
   where item_id = tests.uid('item_a_draft') and tag_code = 'vegetarian'),
  'a server-side change to a tag clears its confirmation'
);

-- ---------------------------------------------------------------------------------------------
-- Other people
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_b');
select is(
  tests.rows($$update public.menu_items set photo_path = null where id = tests.uid('item_a_draft')$$),
  0, 'owner B cannot take the photo off restaurant A''s dish'
);
select is(
  tests.rows($$delete from public.menu_items where id = tests.uid('item_a_draft')$$),
  0, 'owner B cannot delete restaurant A''s dish'
);
select is(
  tests.rows($$update public.menus set name = 'Mine' where id = tests.uid('menu_a_draft')$$),
  0, 'owner B cannot rename restaurant A''s draft'
);
select throws_ok(
  $$update public.item_tags set confirmed_at = now() where item_id = tests.uid('item_a_draft')$$,
  '42501', null, 'owner B cannot confirm restaurant A''s tags'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.tags (code, kind, label_key) values ('fake', 'other', 'tags.fake')$$,
  '42501', null, 'nobody signed in can add to the global tag list'
);

select tests.as_postgres();

select * from finish();
rollback;
