-- App scan and Home (app milestone M3): what the app's scanner, "Enter restaurant code" and Home
-- screens read, plus the storage bucket for restaurant logos and menu photos.
-- See docs/DATA_MODEL.md, "Scanning and Home".
--
-- * resolve_qr_code(code): anyone may turn a code from a table QR into the restaurant and table
--   it belongs to. Each found code counts one scan. Unknown codes, inactive tables and restaurants
--   diners cannot see return nothing, so a scan never tells a stranger more than the public
--   profile does.
-- * get_my_restaurants(): the signed-in diner's restaurants for Home, newest visit first.
-- * restaurant-media: a public bucket. Only server code writes to it for now; owners upload
--   through the dashboard from W3, which adds its own policies.

-- ---------------------------------------------------------------------------------------------
-- qr_codes: a scan is not an edit
-- ---------------------------------------------------------------------------------------------

-- updated_at says when a code was last changed. Counting a scan updates scan_count only, so the
-- trigger now runs for the columns a person edits.
drop trigger qr_codes_set_updated_at on public.qr_codes;

create trigger qr_codes_set_updated_at
  before update of code, restaurant_id, table_id, kind on public.qr_codes
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- resolve_qr_code
-- ---------------------------------------------------------------------------------------------

-- The code as stored: upper case, no spaces or dashes (packages/shared normalizeQrCode).
-- Returns null when it cannot be a code, so nothing is looked up.
create function private.normalize_qr_code(p_code text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select v.code
  from (select upper(regexp_replace(coalesce(p_code, ''), '[[:space:]-]', '', 'g')) as code) v
  where v.code ~ ('^[' || private.code_alphabet() || ']{6,12}$')
$$;

create function public.resolve_qr_code(p_code text)
returns table (
  restaurant_slug text,
  restaurant_name text,
  table_id uuid,
  table_label text,
  kind public.qr_kind
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := private.normalize_qr_code(p_code);
  v_id uuid;
begin
  if v_code is null then
    return;
  end if;

  select q.id into v_id
  from public.qr_codes q
  join public.restaurants r on r.id = q.restaurant_id
  left join public.dining_tables t
    on t.id = q.table_id and t.restaurant_id = q.restaurant_id
  where q.code = v_code
    and private.is_visible_restaurant(r.id, r.status)
    and (q.table_id is null or t.active);

  if v_id is null then
    return;
  end if;

  update public.qr_codes q set scan_count = q.scan_count + 1 where q.id = v_id;

  return query
  select r.slug, r.name, t.id, t.label, q.kind
  from public.qr_codes q
  join public.restaurants r on r.id = q.restaurant_id
  left join public.dining_tables t
    on t.id = q.table_id and t.restaurant_id = q.restaurant_id
  where q.id = v_id;
end;
$$;

comment on function public.resolve_qr_code(text) is
  'The restaurant and table a QR code belongs to, counting one scan. Empty for unknown codes, inactive tables and restaurants diners cannot see.';

-- ---------------------------------------------------------------------------------------------
-- get_my_restaurants
-- ---------------------------------------------------------------------------------------------

-- Only a diner with a guest profile has restaurants; an anonymous session gets no rows.
create function public.get_my_restaurants()
returns table (
  slug text,
  name text,
  logo_path text,
  theme jsonb,
  status public.restaurant_status,
  visit_count integer,
  last_visit_at timestamptz,
  points_balance integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.slug, r.name, r.logo_path, r.theme, r.status, gr.visit_count, gr.last_visit_at,
    gr.points_balance
  from public.guests g
  join public.guest_restaurants gr on gr.guest_id = g.id
  join public.restaurants r on r.id = gr.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by gr.last_visit_at desc nulls last, gr.first_seen_at desc, r.name
$$;

comment on function public.get_my_restaurants() is
  'The signed-in diner''s restaurants for Home, newest visit first. Empty without a guest profile.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

-- Server code has no use for either: the web app looks codes up with the publishable key, and
-- Home is the signed-in diner's own.
revoke all on function private.normalize_qr_code(text) from public;
revoke all on function public.resolve_qr_code(text) from public, anon, authenticated, service_role;
revoke all on function public.get_my_restaurants() from public, anon, authenticated, service_role;

grant execute on function public.resolve_qr_code(text) to anon, authenticated;
grant execute on function public.get_my_restaurants() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Storage: restaurant-media
-- ---------------------------------------------------------------------------------------------

-- Logos and menu photos, read through public URLs. logo_path and menu_items.photo_path hold a
-- folder in this bucket, and each size is a WebP file in it (packages/shared restaurantMediaUrl):
-- the free plan has no image transformations, so sizes are made when a photo is uploaded.
-- No policies on storage.objects: only server code (the service role) writes for now.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-media', 'restaurant-media', true, 2097152, array['image/webp'])
on conflict (id) do nothing;
