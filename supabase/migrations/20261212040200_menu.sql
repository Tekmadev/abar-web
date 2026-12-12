-- W1: menus (build plan section 7.2). Mirrors how Square and Toast store catalogs.
--
-- Every child table carries restaurant_id, checked by composite foreign keys against its parent,
-- so policies test membership without joins and a row can never point into another restaurant.

-- ---------------------------------------------------------------------------------------------
-- Reference data: tags
-- ---------------------------------------------------------------------------------------------

create table public.tags (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  kind public.tag_kind not null,
  -- Copy key in packages/shared/src/copy (tags.<code>).
  label_key text not null check (label_key ~ '^tags\.[a-zA-Z0-9_]+$'),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.tags is
  'Global list of allergen, diet and other tags. Covers Health Canada''s priority allergens.';

insert into public.tags (code, kind, label_key, position) values
  ('gluten', 'allergen', 'tags.gluten', 10),
  ('wheat', 'allergen', 'tags.wheat', 20),
  ('dairy', 'allergen', 'tags.dairy', 30),
  ('egg', 'allergen', 'tags.egg', 40),
  ('peanut', 'allergen', 'tags.peanut', 50),
  ('tree_nut', 'allergen', 'tags.tree_nut', 60),
  ('sesame', 'allergen', 'tags.sesame', 70),
  ('soy', 'allergen', 'tags.soy', 80),
  ('fish', 'allergen', 'tags.fish', 90),
  ('shellfish', 'allergen', 'tags.shellfish', 100),
  ('mustard', 'allergen', 'tags.mustard', 110),
  ('sulphites', 'allergen', 'tags.sulphites', 120),
  ('vegetarian', 'diet', 'tags.vegetarian', 200),
  ('vegan', 'diet', 'tags.vegan', 210),
  ('gluten_free', 'diet', 'tags.gluten_free', 220),
  ('dairy_free', 'diet', 'tags.dairy_free', 230),
  ('halal', 'diet', 'tags.halal', 240),
  ('kosher', 'diet', 'tags.kosher', 250),
  ('spicy', 'other', 'tags.spicy', 300);

create function private.are_tag_codes(p_codes text[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select bool_and(exists (select 1 from public.tags t where t.code = c)) from unnest(p_codes) c),
    true
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- availability_windows and menu_imports (referenced by menus and sections)
-- ---------------------------------------------------------------------------------------------

create table public.availability_windows (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  -- 0 is Sunday, 6 is Saturday, in the restaurant's time zone.
  days smallint[] not null check (
    cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
  ),
  start_time time not null,
  -- An end before the start runs past midnight.
  end_time time not null check (end_time <> start_time),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id)
);

create index availability_windows_restaurant_idx on public.availability_windows (restaurant_id);

create trigger availability_windows_set_updated_at
  before update on public.availability_windows
  for each row execute function private.set_updated_at();

create table public.menu_imports (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- Storage paths of the uploaded files.
  files text[] not null check (cardinality(files) between 1 and 10),
  status public.import_status not null default 'queued',
  model text,
  -- The structured extraction, validated by MenuImportResult in packages/shared.
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  error text,
  cost_cents integer check (cost_cents >= 0),
  duration_ms integer check (duration_ms >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index menu_imports_restaurant_idx on public.menu_imports (restaurant_id, created_at desc);

create trigger menu_imports_set_updated_at
  before update on public.menu_imports
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- menus, sections, items, variants
-- ---------------------------------------------------------------------------------------------

create table public.menus (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  status public.menu_status not null default 'draft',
  version integer not null default 1 check (version >= 1),
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  source_import_id uuid references public.menu_imports (id) on delete set null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  constraint menus_published_has_date check (status = 'draft' or published_at is not null)
);

-- One live and one draft copy of each menu name per restaurant. Publishing swaps them in one
-- transaction (phase W3).
create unique index menus_one_published_per_name
  on public.menus (restaurant_id, lower(name)) where status = 'published';
create unique index menus_one_draft_per_name
  on public.menus (restaurant_id, lower(name)) where status = 'draft';

create trigger menus_set_updated_at
  before update on public.menus
  for each row execute function private.set_updated_at();

create table public.menu_sections (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null,
  restaurant_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  description text check (length(description) <= 500),
  position integer not null default 0,
  availability_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  foreign key (menu_id, restaurant_id)
    references public.menus (id, restaurant_id) on delete cascade,
  foreign key (availability_id, restaurant_id)
    references public.availability_windows (id, restaurant_id) on delete set null (availability_id)
);

create index menu_sections_menu_idx on public.menu_sections (menu_id, position);
create index menu_sections_restaurant_idx on public.menu_sections (restaurant_id);
create index menu_sections_availability_idx on public.menu_sections (availability_id);

create trigger menu_sections_set_updated_at
  before update on public.menu_sections
  for each row execute function private.set_updated_at();

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null,
  restaurant_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  description text check (length(description) <= 1000),
  -- Null when the price comes only from variants.
  base_price_cents integer check (base_price_cents between 0 and 10000000),
  photo_path text check (length(photo_path) <= 500),
  position integer not null default 0,
  is_available boolean not null default true,
  -- "Sold out today": hidden from ordering until this time.
  sold_out_until timestamptz,
  badges text[] not null default '{}' check (
    cardinality(badges) <= 6 and badges <@ array[
      'popular', 'chef_pick', 'new', 'spicy_level_1', 'spicy_level_2', 'spicy_level_3'
    ]
  ),
  -- Anything unusual (pairing notes and so on), validated by MenuItemExtras.
  extras jsonb not null default '{}' check (jsonb_typeof(extras) = 'object'),
  ai_confidence numeric(3, 2) check (ai_confidence between 0 and 1),
  needs_review boolean not null default false,
  external_ref text check (length(external_ref) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  foreign key (section_id, restaurant_id)
    references public.menu_sections (id, restaurant_id) on delete cascade
);

create index menu_items_section_idx on public.menu_items (section_id, position);
create index menu_items_restaurant_idx on public.menu_items (restaurant_id);

create trigger menu_items_set_updated_at
  before update on public.menu_items
  for each row execute function private.set_updated_at();

create table public.item_variants (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  restaurant_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 60),
  price_cents integer not null check (price_cents between 0 and 10000000),
  position integer not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (item_id, restaurant_id)
    references public.menu_items (id, restaurant_id) on delete cascade
);

create index item_variants_item_idx on public.item_variants (item_id, position);
create index item_variants_restaurant_idx on public.item_variants (restaurant_id);
create unique index item_variants_one_default on public.item_variants (item_id) where is_default;

create trigger item_variants_set_updated_at
  before update on public.item_variants
  for each row execute function private.set_updated_at();

-- An item with variants has exactly one default, checked when the transaction commits so an
-- editor can move the default from one variant to another.
create function private.check_one_default_variant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_item_id uuid := case when tg_op = 'DELETE' then old.item_id else new.item_id end;
  v_variants integer;
  v_defaults integer;
begin
  select count(*), count(*) filter (where is_default)
    into v_variants, v_defaults
    from public.item_variants
    where item_id = v_item_id;
  if v_variants > 0 and v_defaults <> 1 then
    raise exception 'An item with variants needs exactly one default variant'
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger item_variants_one_default_check
  after insert or update or delete on public.item_variants
  deferrable initially deferred
  for each row execute function private.check_one_default_variant();

-- ---------------------------------------------------------------------------------------------
-- Modifiers (restaurant-wide, reusable across items)
-- ---------------------------------------------------------------------------------------------

create table public.modifier_groups (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  min_select integer not null default 0 check (min_select between 0 and 50),
  -- Null means no upper limit.
  max_select integer check (max_select between 1 and 50),
  -- The first N selections cost nothing.
  free_quantity integer not null default 0 check (free_quantity between 0 and 50),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id),
  constraint modifier_groups_min_le_max check (max_select is null or min_select <= max_select)
);

create index modifier_groups_restaurant_idx on public.modifier_groups (restaurant_id);

create trigger modifier_groups_set_updated_at
  before update on public.modifier_groups
  for each row execute function private.set_updated_at();

create table public.item_modifier_groups (
  item_id uuid not null,
  group_id uuid not null,
  restaurant_id uuid not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (item_id, group_id),
  foreign key (item_id, restaurant_id)
    references public.menu_items (id, restaurant_id) on delete cascade,
  foreign key (group_id, restaurant_id)
    references public.modifier_groups (id, restaurant_id) on delete cascade
);

create index item_modifier_groups_group_idx on public.item_modifier_groups (group_id);
create index item_modifier_groups_restaurant_idx on public.item_modifier_groups (restaurant_id);

create table public.modifier_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  restaurant_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  -- Can be negative ("No cheese, -$1.00").
  price_delta_cents integer not null default 0 check (price_delta_cents between -1000000 and 1000000),
  is_default boolean not null default false,
  is_available boolean not null default true,
  position integer not null default 0,
  external_ref text check (length(external_ref) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (group_id, restaurant_id)
    references public.modifier_groups (id, restaurant_id) on delete cascade
);

create index modifier_options_group_idx on public.modifier_options (group_id, position);
create index modifier_options_restaurant_idx on public.modifier_options (restaurant_id);

create trigger modifier_options_set_updated_at
  before update on public.modifier_options
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- item_tags: allergen and diet information, shown to diners only once confirmed
-- ---------------------------------------------------------------------------------------------

create table public.item_tags (
  item_id uuid not null,
  tag_code text not null references public.tags (code) on update cascade,
  restaurant_id uuid not null,
  status public.tag_status not null,
  source public.tag_source not null,
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (item_id, tag_code),
  foreign key (item_id, restaurant_id)
    references public.menu_items (id, restaurant_id) on delete cascade,
  -- confirmed_by may become null later if that account is deleted; the date stays.
  constraint item_tags_confirmer_has_date check (confirmed_by is null or confirmed_at is not null)
);

create index item_tags_restaurant_idx on public.item_tags (restaurant_id);
create index item_tags_tag_idx on public.item_tags (tag_code);

create trigger item_tags_set_updated_at
  before update on public.item_tags
  for each row execute function private.set_updated_at();

-- Who confirmed a tag is decided here, never by the client:
-- * a restaurant member who adds or changes a tag has confirmed it, as themselves, now;
-- * a member confirms an AI tag by setting confirmed_at, and clears it by setting it to null;
-- * server code (the menu import) that changes a tag's status clears the confirmation.
create function private.stamp_tag_confirmation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_client boolean := current_user in ('authenticated', 'anon');
begin
  if v_client then
    if tg_op = 'INSERT' or new.status is distinct from old.status then
      new.source := 'owner';
      new.confirmed_by := v_user;
      new.confirmed_at := now();
    elsif new.confirmed_at is null then
      new.confirmed_by := null;
    elsif old.confirmed_at is null or new.confirmed_at is distinct from old.confirmed_at then
      new.confirmed_by := v_user;
      new.confirmed_at := now();
    else
      new.confirmed_by := old.confirmed_by;
    end if;
  elsif tg_op = 'UPDATE'
    and new.status is distinct from old.status
    and new.confirmed_at is not distinct from old.confirmed_at
  then
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;
  return new;
end;
$$;

create trigger item_tags_stamp_confirmation
  before insert or update on public.item_tags
  for each row execute function private.stamp_tag_confirmation();

-- ---------------------------------------------------------------------------------------------
-- Published menus are read-only for clients
-- ---------------------------------------------------------------------------------------------
-- Diners only ever see a published menu, and it changes only when a draft is published (a
-- security-definer function, phase W3). The one exception is availability: staff can mark an
-- item sold out or available again on the live menu at any time.

create function private.menu_status_of_section(p_section_id uuid)
returns public.menu_status
language sql
stable
security definer
set search_path = ''
as $$
  select m.status from public.menu_sections s join public.menus m on m.id = s.menu_id
  where s.id = p_section_id
$$;

create function private.menu_status_of_item(p_item_id uuid)
returns public.menu_status
language sql
stable
security definer
set search_path = ''
as $$
  select m.status
  from public.menu_items i
  join public.menu_sections s on s.id = i.section_id
  join public.menus m on m.id = s.menu_id
  where i.id = p_item_id
$$;

create function private.guard_live_menu()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_row record := case when tg_op = 'DELETE' then old else new end;
  v_status public.menu_status;
begin
  if current_user not in ('authenticated', 'anon') then
    return v_row;
  end if;

  if tg_table_name = 'menu_sections' then
    select m.status into v_status from public.menus m where m.id = v_row.menu_id;
  elsif tg_table_name = 'menu_items' then
    v_status := private.menu_status_of_section(v_row.section_id);
  else
    v_status := private.menu_status_of_item(v_row.item_id);
  end if;

  -- A row moved from a draft into a live menu (or back) is checked on both sides. Each field is
  -- read only inside the branch for its own table.
  if tg_op = 'UPDATE' then
    if tg_table_name = 'menu_sections' then
      if old.menu_id is distinct from new.menu_id
        and (select m.status from public.menus m where m.id = old.menu_id) <> 'draft'
      then
        v_status := 'published';
      end if;
    elsif tg_table_name = 'menu_items' then
      if old.section_id is distinct from new.section_id
        and private.menu_status_of_section(old.section_id) <> 'draft'
      then
        v_status := 'published';
      end if;
    end if;
  end if;

  if v_status is null or v_status = 'draft' then
    return v_row;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'menu_items'
    and (to_jsonb(new) - 'is_available' - 'sold_out_until' - 'updated_at')
      = (to_jsonb(old) - 'is_available' - 'sold_out_until' - 'updated_at')
  then
    return v_row;
  end if;

  raise exception 'Published menus are read-only. Edit the draft and publish it.'
    using errcode = '42501';
end;
$$;

create trigger menu_sections_guard_live_menu
  before insert or update or delete on public.menu_sections
  for each row execute function private.guard_live_menu();
create trigger menu_items_guard_live_menu
  before insert or update or delete on public.menu_items
  for each row execute function private.guard_live_menu();
create trigger item_variants_guard_live_menu
  before insert or update or delete on public.item_variants
  for each row execute function private.guard_live_menu();
create trigger item_modifier_groups_guard_live_menu
  before insert or update or delete on public.item_modifier_groups
  for each row execute function private.guard_live_menu();
create trigger item_tags_guard_live_menu
  before insert or update or delete on public.item_tags
  for each row execute function private.guard_live_menu();

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.tags enable row level security;
alter table public.availability_windows enable row level security;
alter table public.menu_imports enable row level security;
alter table public.menus enable row level security;
alter table public.menu_sections enable row level security;
alter table public.menu_items enable row level security;
alter table public.item_variants enable row level security;
alter table public.modifier_groups enable row level security;
alter table public.item_modifier_groups enable row level security;
alter table public.modifier_options enable row level security;
alter table public.item_tags enable row level security;

-- tags: the global list is public.
grant select on public.tags to anon, authenticated;

create policy "anyone reads tags"
  on public.tags for select to anon, authenticated
  using (true);

-- availability_windows
grant select, delete on public.availability_windows to authenticated;
grant insert (restaurant_id, name, days, start_time, end_time)
  on public.availability_windows to authenticated;
grant update (name, days, start_time, end_time) on public.availability_windows to authenticated;

create policy "members read availability windows"
  on public.availability_windows for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add availability windows"
  on public.availability_windows for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update availability windows"
  on public.availability_windows for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete availability windows"
  on public.availability_windows for delete to authenticated
  using ((select private.is_member(restaurant_id)));

-- menu_imports: members queue imports and watch them; the import job (service role) does the rest.
grant select on public.menu_imports to authenticated;
grant insert (restaurant_id, files) on public.menu_imports to authenticated;

create policy "members read menu imports"
  on public.menu_imports for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members queue menu imports"
  on public.menu_imports for insert to authenticated
  with check ((select private.is_member(restaurant_id)) and status = 'queued');

-- menus: members create and rename drafts; publishing is a function (phase W3).
grant select on public.menus to authenticated;
grant insert (restaurant_id, name, position) on public.menus to authenticated;
grant update (name, position) on public.menus to authenticated;
grant delete on public.menus to authenticated;

create policy "members read menus"
  on public.menus for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members create draft menus"
  on public.menus for insert to authenticated
  with check ((select private.is_member(restaurant_id)) and status = 'draft');
create policy "members edit draft menus"
  on public.menus for update to authenticated
  using ((select private.is_member(restaurant_id)) and status = 'draft')
  with check ((select private.is_member(restaurant_id)) and status = 'draft');
create policy "members delete draft menus"
  on public.menus for delete to authenticated
  using ((select private.is_member(restaurant_id)) and status = 'draft');

-- Menu content: members have full access to their restaurant's rows; the live-menu guard above
-- keeps published menus read-only apart from availability.
grant select, delete on public.menu_sections to authenticated;
grant insert (menu_id, restaurant_id, name, description, position, availability_id)
  on public.menu_sections to authenticated;
grant update (menu_id, name, description, position, availability_id)
  on public.menu_sections to authenticated;

create policy "members read menu sections"
  on public.menu_sections for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add menu sections"
  on public.menu_sections for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update menu sections"
  on public.menu_sections for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete menu sections"
  on public.menu_sections for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.menu_items to authenticated;
grant insert (
  section_id, restaurant_id, name, description, base_price_cents, photo_path, position,
  is_available, sold_out_until, badges, extras, needs_review, external_ref
) on public.menu_items to authenticated;
grant update (
  section_id, name, description, base_price_cents, photo_path, position, is_available,
  sold_out_until, badges, extras, needs_review, external_ref
) on public.menu_items to authenticated;

create policy "members read menu items"
  on public.menu_items for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add menu items"
  on public.menu_items for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update menu items"
  on public.menu_items for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete menu items"
  on public.menu_items for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.item_variants to authenticated;
grant insert (item_id, restaurant_id, name, price_cents, position, is_default)
  on public.item_variants to authenticated;
grant update (name, price_cents, position, is_default) on public.item_variants to authenticated;

create policy "members read item variants"
  on public.item_variants for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add item variants"
  on public.item_variants for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update item variants"
  on public.item_variants for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete item variants"
  on public.item_variants for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.modifier_groups to authenticated;
grant insert (restaurant_id, name, min_select, max_select, free_quantity, position)
  on public.modifier_groups to authenticated;
grant update (name, min_select, max_select, free_quantity, position)
  on public.modifier_groups to authenticated;

create policy "members read modifier groups"
  on public.modifier_groups for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add modifier groups"
  on public.modifier_groups for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update modifier groups"
  on public.modifier_groups for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete modifier groups"
  on public.modifier_groups for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.item_modifier_groups to authenticated;
grant insert (item_id, group_id, restaurant_id, position)
  on public.item_modifier_groups to authenticated;
grant update (position) on public.item_modifier_groups to authenticated;

create policy "members read item modifier groups"
  on public.item_modifier_groups for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add item modifier groups"
  on public.item_modifier_groups for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update item modifier groups"
  on public.item_modifier_groups for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete item modifier groups"
  on public.item_modifier_groups for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.modifier_options to authenticated;
grant insert (
  group_id, restaurant_id, name, price_delta_cents, is_default, is_available, position,
  external_ref
) on public.modifier_options to authenticated;
grant update (name, price_delta_cents, is_default, is_available, position, external_ref)
  on public.modifier_options to authenticated;

create policy "members read modifier options"
  on public.modifier_options for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add modifier options"
  on public.modifier_options for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update modifier options"
  on public.modifier_options for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete modifier options"
  on public.modifier_options for delete to authenticated
  using ((select private.is_member(restaurant_id)));

grant select, delete on public.item_tags to authenticated;
grant insert (item_id, tag_code, restaurant_id, status) on public.item_tags to authenticated;
grant update (status, confirmed_at) on public.item_tags to authenticated;

create policy "members read item tags"
  on public.item_tags for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add item tags"
  on public.item_tags for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update item tags"
  on public.item_tags for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));
create policy "members delete item tags"
  on public.item_tags for delete to authenticated
  using ((select private.is_member(restaurant_id)));

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.are_tag_codes(text[]) from public;
revoke all on function private.check_one_default_variant() from public;
revoke all on function private.stamp_tag_confirmation() from public;
revoke all on function private.menu_status_of_section(uuid) from public;
revoke all on function private.menu_status_of_item(uuid) from public;
revoke all on function private.guard_live_menu() from public;

-- Called from triggers that run as the client.
grant execute on function private.menu_status_of_section(uuid) to authenticated, service_role;
grant execute on function private.menu_status_of_item(uuid) to authenticated, service_role;
grant execute on function private.are_tag_codes(text[]) to authenticated, service_role;
