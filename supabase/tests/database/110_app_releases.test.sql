-- App releases: anyone reads the newest build for a variant and platform through
-- get_latest_app_release(); only server code adds builds, and nobody changes or deletes one.
-- Allowed and denied cases as anon, an anonymous session, a signed-in diner and the service role.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(31);

-- ---------------------------------------------------------------------------------------------
-- Nothing recorded yet
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();

select is(
  (select count(*)::integer from public.get_latest_app_release('preview', 'android')),
  0, 'with no builds recorded there is no latest release'
);

-- ---------------------------------------------------------------------------------------------
-- The service role adds builds
-- ---------------------------------------------------------------------------------------------

select tests.as_service();

select lives_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.3.0', 3, 'https://example.com/builds/3')$$,
  'the service role adds a build'
);
select lives_ok(
  $$insert into public.app_releases
      (variant, platform, version, build_number, install_url, min_supported_build, released_at)
    values ('preview', 'android', '0.4.0', 5, 'https://example.com/builds/5', 4,
      '2026-12-14T15:00:00Z')$$,
  'and a newer build with the oldest build that still works'
);
select lives_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.3.1', 4, 'https://example.com/builds/4')$$,
  'a build recorded late keeps its place by build number'
);
select lives_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'ios', '0.2.0', 2, 'https://example.com/builds/ios-2'),
      ('production', 'android', '1.0.0', 1, 'https://example.com/store/abar')$$,
  'builds for another platform and another variant'
);
select is(
  (select count(*)::integer from public.app_releases),
  5, 'the service role reads the builds back'
);

select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.4.0', 5, 'https://example.com/builds/5-again')$$,
  '23505', null, 'a build number is recorded once per variant and platform'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.5.0', 6, 'http://example.com/builds/6')$$,
  '23514', null, 'the install link must use https'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.5.0', 6, 'https://example.com/builds/ 6')$$,
  '23514', null, 'the install link has no spaces'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', 'v0.5', 6, 'https://example.com/builds/6')$$,
  '23514', null, 'the version is three numbers'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '0.5.0', 0, 'https://example.com/builds/0')$$,
  '23514', null, 'build numbers start at 1'
);
select throws_ok(
  $$insert into public.app_releases
      (variant, platform, version, build_number, install_url, min_supported_build)
    values ('preview', 'android', '0.5.0', 6, 'https://example.com/builds/6', 7)$$,
  '23514', null, 'the oldest working build cannot be newer than the build itself'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('staging', 'android', '0.5.0', 6, 'https://example.com/builds/6')$$,
  '22P02', null, 'only the three variants exist'
);

select throws_ok(
  $$update public.app_releases set install_url = 'https://example.com/other'$$,
  '42501', null, 'the service role cannot change a build'
);
select throws_ok(
  $$delete from public.app_releases$$,
  '42501', null, 'the service role cannot delete a build'
);

-- ---------------------------------------------------------------------------------------------
-- Anyone reads the newest build
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();

select is(
  (select build_number from public.get_latest_app_release('preview', 'android')),
  5, 'anon gets the highest build number'
);
select is(
  (select version from public.get_latest_app_release('preview', 'android')),
  '0.4.0', 'with its version'
);
select is(
  (select install_url from public.get_latest_app_release('preview', 'android')),
  'https://example.com/builds/5', 'where to install it'
);
select is(
  (select min_supported_build from public.get_latest_app_release('preview', 'android')),
  4, 'the oldest build that still works'
);
select is(
  (select released_at from public.get_latest_app_release('preview', 'android')),
  '2026-12-14T15:00:00Z'::timestamptz, 'and when it was released'
);
select is(
  (select count(*)::integer from public.get_latest_app_release('preview', 'android')),
  1, 'one row only'
);
select is(
  (select build_number from public.get_latest_app_release('preview', 'ios')),
  2, 'each platform has its own builds'
);
select is(
  (select min_supported_build from public.get_latest_app_release('preview', 'ios')),
  null, 'and a build without a minimum leaves every build working'
);
select is(
  (select version from public.get_latest_app_release('production', 'android')),
  '1.0.0', 'each variant has its own builds'
);
select is(
  (select count(*)::integer from public.get_latest_app_release('development', 'android')),
  0, 'a variant with no builds has no latest release'
);
select throws_ok(
  $$select count(*) from public.app_releases$$,
  '42501', null, 'anon cannot read the table itself'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '9.9.9', 99, 'https://example.com/fake')$$,
  '42501', null, 'anon cannot add a build'
);

-- ---------------------------------------------------------------------------------------------
-- Signed-in diners, anonymous sessions included
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as_anonymous('anon_x');
select is(
  (select build_number from public.get_latest_app_release('preview', 'android')),
  5, 'an anonymous session reads the newest build'
);

select tests.authenticate_as('guest_g');
select is(
  (select build_number from public.get_latest_app_release('preview', 'android')),
  5, 'a signed-in diner reads the newest build'
);
select throws_ok(
  $$insert into public.app_releases (variant, platform, version, build_number, install_url)
    values ('preview', 'android', '9.9.9', 99, 'https://example.com/fake')$$,
  '42501', null, 'a signed-in diner cannot add a build'
);

select tests.as_postgres();

select ok(
  not has_function_privilege('service_role',
    'public.get_latest_app_release(public.app_variant, public.app_platform)', 'execute'),
  'server code has no use for the lookup: it reads the table'
);

select * from finish();
rollback;
