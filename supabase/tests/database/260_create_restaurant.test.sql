-- Creating a restaurant: who may, what the draft looks like and who sees it, its address, retries
-- and the limit on unfinished ones.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(32);

-- What create_restaurant() answered, by name.
create temporary table made (name text primary key, answer jsonb);
grant select, insert on made to authenticated;
create function tests.make(p_as text, p_name text, p_request text default null)
returns jsonb
language sql
as $$
  insert into made
  values (
    p_as,
    public.create_restaurant(tests.uid('request_' || coalesce(p_request, p_as)), p_name, 'America/Toronto')
  )
  returning answer
$$;
create function tests.made_id(p_as text)
returns uuid
language sql
stable
as $$ select (answer -> 'restaurant' ->> 'id')::uuid from made where name = p_as $$;

-- ---------------------------------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------------------------------

select is(private.slug_from_name('Bella Casa'), 'bella-casa', 'words are joined by hyphens');
select is(
  private.slug_from_name('  Joe''s Café & Grill!  '), 'joes-cafe-and-grill',
  'accents and apostrophes go, and & is "and"'
);
select is(private.slug_from_name('Chez L’Ami'), 'chez-lami', 'a curly apostrophe goes too');
select is(private.slug_from_name('আবার'), 'restaurant', 'a name with no Latin letters gets a plain one');
select is(private.slug_from_name('7'), 'restaurant', 'so does one that is too short');
select ok(
  private.is_valid_slug(private.slug_from_name(repeat('Very long name ', 20)))
    and length(private.slug_from_name(repeat('Very long name ', 20))) <= 50,
  'a long name is cut, and is still a valid address'
);

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), 'Sneaky', 'America/Toronto')$$,
  '42501', null, 'nobody creates a restaurant without signing in'
);
select tests.as_service();
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), 'Sneaky', 'America/Toronto')$$,
  '42501', null, 'the service role has no use for it'
);
select tests.authenticate_as_anonymous('anon_x');
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), 'Sneaky', 'America/Toronto')$$,
  '42501', null, 'an anonymous session owns no restaurant'
);

-- ---------------------------------------------------------------------------------------------
-- A draft of one's own
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  tests.make('first', E'  Trattoria   Nonna ') - 'restaurant', '{"ok": true}'::jsonb,
  'anyone with an account can create a restaurant'
);
select is(
  (select answer -> 'restaurant' from made where name = 'first') - 'id',
  '{"slug": "trattoria-nonna", "name": "Trattoria Nonna", "status": "draft", "logo_path": null, "role": "owner"}'::jsonb,
  'it is a draft, with a tidy name and its address'
);
select is(
  public.get_managed_restaurants(),
  jsonb_build_array((select answer -> 'restaurant' from made where name = 'first')),
  'and it is among the restaurants they run, in the same words'
);
select is(
  (select array[r.timezone, r.currency, r.country, r.ordering_mode::text]
   from public.restaurants r where r.id = tests.made_id('first')),
  array['America/Toronto', 'CAD', 'CA', 'abar_screen'], 'with the time zone given and the defaults'
);
select is(
  tests.rows($$update public.restaurants set city = 'Hamilton' where id = tests.made_id('first')$$),
  1, 'its owner fills in the rest'
);
select throws_ok(
  $$update public.restaurants set status = 'live' where id = tests.made_id('first')$$,
  '42501', null, 'but cannot make it live'
);
select throws_ok(
  $$update public.restaurants set create_request_id = null where id = tests.made_id('first')$$,
  '42501', null, 'or touch the request that made it'
);

select tests.authenticate_as('guest_h');
select is(
  (select count(*)::int from public.restaurants where id = tests.made_id('first')),
  0, 'nobody else signed in sees the draft'
);
select is(
  tests.rows($$update public.restaurants set name = 'Mine' where id = tests.made_id('first')$$),
  0, 'or changes it'
);
select tests.as_anon();
select is(
  (select count(*)::int from public.get_restaurant_profile('trattoria-nonna')),
  0, 'and a guest does not find its page'
);

-- ---------------------------------------------------------------------------------------------
-- Retries, the same name twice, and bad input
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(
  tests.make('again', 'Trattoria Nonna', 'first'),
  (select answer from made where name = 'first'),
  'the same request answers with the same restaurant'
);
select is(
  (select count(*)::int from public.restaurants where name = 'Trattoria Nonna'),
  1, 'and makes no second one'
);

select tests.authenticate_as('guest_h');
select is(
  tests.make('namesake', 'Trattoria Nonna', 'first') -> 'restaurant' ->> 'slug',
  'trattoria-nonna-2', 'a name that is taken gets a number, also for the same id from another account'
);
select isnt(
  tests.made_id('namesake'), tests.made_id('first'), 'and is another restaurant'
);

select tests.as_postgres();
insert into public.restaurants (slug, name)
select 'trattoria-nonna-' || n, 'Trattoria Nonna' from generate_series(3, 9) n;
select tests.authenticate_as('guest_h');
select ok(
  tests.make('common', 'Trattoria Nonna') -> 'restaurant' ->> 'slug'
    ~ '^trattoria-nonna-[a-z0-9]{6}$', 'a very common one gets something random'
);

select throws_ok(
  $$select public.create_restaurant(null, 'Bella', 'America/Toronto')$$,
  '22023', null, 'a request id is needed'
);
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), '   ', 'America/Toronto')$$,
  '22023', null, 'so is a name'
);
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), repeat('a', 121), 'America/Toronto')$$,
  '22023', null, 'of at most 120 characters'
);
select throws_ok(
  $$select public.create_restaurant(gen_random_uuid(), 'Bella', 'Mars/Olympus')$$,
  '22023', null, 'and a real time zone'
);

-- ---------------------------------------------------------------------------------------------
-- Three unfinished ones at most
-- ---------------------------------------------------------------------------------------------

select is(
  tests.make('third', 'Third') ->> 'ok', 'true', 'a third unfinished restaurant is fine'
);
select is(
  tests.make('fourth', 'Fourth'), '{"ok": false, "error": "too_many_drafts"}'::jsonb,
  'a fourth is not'
);
select is(
  tests.make('third_again', 'Third', 'third') ->> 'ok', 'true', 'a retry still gets its answer'
);
select tests.as_postgres();
update public.restaurants set status = 'live' where id = tests.made_id('third');
select tests.authenticate_as('guest_h');
select is(
  tests.make('fifth', 'Fifth') ->> 'ok', 'true', 'one that is live does not count'
);

select * from finish();
rollback;
