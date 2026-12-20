-- Menus: members edit drafts; the published menu is read-only apart from availability; allergen
-- tags are confirmed only by a member, as themselves; other restaurants and guests are denied.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(36);

-- ---------------------------------------------------------------------------------------------
-- menus
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select lives_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_a'), 'Brunch')$$,
  'owner A creates a draft menu'
);
select is(
  (select status::text from public.menus where restaurant_id = tests.uid('rest_a') and name = 'Brunch'),
  'draft', 'a new menu is always a draft'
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
  tests.rows($$update public.menus set position = 2 where id = tests.uid('menu_a_draft')$$),
  1, 'owner A edits the draft menu'
);
select throws_ok(
  $$insert into public.menus (restaurant_id, name) values (tests.uid('rest_a'), 'dinner')$$,
  '23505', null, 'one draft per menu name'
);

-- ---------------------------------------------------------------------------------------------
-- The live menu guard
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$update public.menu_items set name = 'Spaghetti Deluxe' where id = tests.uid('item_a_published')$$,
  '42501', 'Published menus are read-only. Edit the draft and publish it.',
  'a published item cannot be renamed'
);
select throws_ok(
  $$update public.menu_items set base_price_cents = 1 where id = tests.uid('item_a_published')$$,
  '42501', null, 'a published price cannot change'
);
select is(
  tests.rows($$update public.menu_items set sold_out_until = now() + interval '6 hours'
    where id = tests.uid('item_a_published')$$),
  1, 'staff mark a published item sold out for today'
);
select is(
  tests.rows($$update public.menu_items set is_available = false where id = tests.uid('item_a_published')$$),
  1, 'staff mark a published item unavailable'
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
select is(
  tests.rows($$update public.menu_items set name = 'Spaghetti al pomodoro', base_price_cents = 1900
    where id = tests.uid('item_a_draft')$$),
  1, 'owner A edits a draft item'
);
select lives_ok(
  $$insert into public.menu_sections (menu_id, restaurant_id, name)
    values (tests.uid('menu_a_draft'), tests.uid('rest_a'), 'Desserts')$$,
  'owner A adds a section to the draft'
);
select throws_ok(
  $$insert into public.menu_sections (menu_id, restaurant_id, name)
    values (tests.uid('menu_a_draft'), tests.uid('rest_b'), 'Cross')$$,
  '42501', null, 'a section cannot claim another restaurant'
);
select throws_ok(
  $$insert into public.item_modifier_groups (item_id, group_id, restaurant_id)
    values (tests.uid('item_a_draft'), tests.uid('group_b'), tests.uid('rest_a'))$$,
  '42501', null, 'a client cannot put choices on a dish directly, another restaurant''s least of all'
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

select is(
  tests.rows($$update public.item_tags set confirmed_at = '2000-01-01'
    where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'$$),
  1, 'owner A confirms an AI-suggested allergen tag'
);
select ok(
  (select confirmed_by = tests.uid('owner_a') and confirmed_at > now() - interval '1 minute'
   from public.item_tags where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'),
  'the confirmation is stamped with owner A and the current time, whatever the client sent'
);
select is(
  tests.rows($$update public.item_tags set confirmed_at = null
    where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'$$),
  1, 'owner A takes a confirmation back'
);
select ok(
  (select confirmed_by is null from public.item_tags
   where item_id = tests.uid('item_a_draft') and tag_code = 'gluten'),
  'taking a confirmation back clears who confirmed it'
);
select lives_ok(
  $$insert into public.item_tags (item_id, tag_code, restaurant_id, status)
    values (tests.uid('item_a_draft'), 'dairy', tests.uid('rest_a'), 'may_contain')$$,
  'owner A adds a tag'
);
select ok(
  (select source = 'owner' and confirmed_by = tests.uid('owner_a') from public.item_tags
   where item_id = tests.uid('item_a_draft') and tag_code = 'dairy'),
  'a tag a member adds is theirs and confirmed'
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
  tests.rows($$update public.menu_items set is_available = false where id = tests.uid('item_a_published')$$),
  0, 'owner B cannot mark restaurant A''s item sold out'
);
select is(
  tests.rows($$update public.item_tags set confirmed_at = now() where item_id = tests.uid('item_a_draft')$$),
  0, 'owner B cannot confirm restaurant A''s tags'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.tags (code, kind, label_key) values ('fake', 'other', 'tags.fake')$$,
  '42501', null, 'nobody signed in can add to the global tag list'
);

select tests.as_postgres();

select * from finish();
rollback;
