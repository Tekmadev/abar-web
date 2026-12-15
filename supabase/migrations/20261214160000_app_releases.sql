-- App releases: the newest build of the diner app for each variant and platform, so the app can
-- tell a diner that a new build is ready to install, or that theirs is too old to keep working.
-- Over-the-air updates cover most changes; a new build is needed when native code changes, and
-- only this record can point an installed app at it. See docs/DATA_MODEL.md, "App releases".
--
-- * get_latest_app_release(variant, platform): anyone may read the newest build. It holds nothing
--   private: a version, a build number, where to install it, and the oldest build that still works.
-- * app_releases: no client access. Server code (the service role) may add a row and read rows
--   back; nothing changes or deletes one. A wrong row is fixed by adding a newer build.

create type public.app_variant as enum ('development', 'preview', 'production');
create type public.app_platform as enum ('android', 'ios');

-- ---------------------------------------------------------------------------------------------
-- app_releases
-- ---------------------------------------------------------------------------------------------

create table public.app_releases (
  id uuid primary key default gen_random_uuid(),
  variant public.app_variant not null,
  platform public.app_platform not null,
  -- The version people see, such as 1.2.0 (expo.version in the app).
  version text not null check (version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$'),
  -- The build number the app reads from the phone (Android versionCode, iOS buildNumber). Newer
  -- builds have higher numbers, and the newest is the highest.
  build_number integer not null check (build_number between 1 and 2100000000),
  -- Where a diner installs this build: a store page, or the download page of a test build.
  install_url text not null
    check (length(install_url) <= 500 and install_url ~ '^https://[^[:space:]]+$'),
  -- Builds below this one no longer work and must update. Null: every build still works.
  min_supported_build integer
    check (min_supported_build between 1 and 2100000000 and min_supported_build <= build_number),
  released_at timestamptz not null default clock_timestamp(),
  constraint app_releases_build_key unique (variant, platform, build_number)
);

comment on table public.app_releases is
  'Builds of the diner app, one row per build. Read through get_latest_app_release(); only server code adds rows.';

-- ---------------------------------------------------------------------------------------------
-- get_latest_app_release
-- ---------------------------------------------------------------------------------------------

-- One row, or none when no build of that variant and platform is recorded.
create function public.get_latest_app_release(
  p_variant public.app_variant,
  p_platform public.app_platform
)
returns table (
  version text,
  build_number integer,
  install_url text,
  min_supported_build integer,
  released_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.version, a.build_number, a.install_url, a.min_supported_build, a.released_at
  from public.app_releases a
  where a.variant = p_variant and a.platform = p_platform
  order by a.build_number desc
  limit 1
$$;

comment on function public.get_latest_app_release(public.app_variant, public.app_platform) is
  'The newest build of the diner app for a variant and platform, with the oldest build that still works. Empty when none is recorded.';

-- ---------------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------------

-- No policies: clients read only through get_latest_app_release().
alter table public.app_releases enable row level security;

revoke all on public.app_releases from public, anon, authenticated, service_role;
grant select, insert on public.app_releases to service_role;

revoke all on function public.get_latest_app_release(public.app_variant, public.app_platform)
  from public, anon, authenticated, service_role;
grant execute on function public.get_latest_app_release(public.app_variant, public.app_platform)
  to anon, authenticated;
