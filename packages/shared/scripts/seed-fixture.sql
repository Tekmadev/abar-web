-- Captures what the public API returns for the seeded demo restaurants, as a test fixture:
--   psql "$DB_URL" -X -q -tA -f packages/shared/scripts/seed-fixture.sql \
--     > packages/shared/src/schemas/fixtures/seed-public-api.json
-- Run it against a database loaded with supabase/seed.sql, as the anon role sees it.
set role anon;
select jsonb_build_object(
  'profiles', (
    select jsonb_object_agg(slug, (select to_jsonb(p) from public.get_restaurant_profile(slug) p))
    from unnest(array['bella-casa', 'verde-kitchen', 'harbour', 'noir', 'petal']) slug
  ),
  'menus', (
    select jsonb_object_agg(slug, public.get_published_menu(slug))
    from unnest(array['bella-casa', 'verde-kitchen', 'harbour', 'noir', 'petal']) slug
  )
);
