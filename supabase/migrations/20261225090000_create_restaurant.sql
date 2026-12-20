-- W2: an owner creates their restaurant (build plan W2, design brief C1 step 1).
--
-- * create_restaurant(request, name, timezone) makes a draft with the caller as its owner. A draft
--   is seen by its members only; the details, logo, menu and offer come after, through the column
--   grants and functions there are.
-- * The address (slug) comes from the name: "Joe's Café & Grill" is joes-cafe-and-grill, then
--   joes-cafe-and-grill-2 when that is taken.
-- * The same request id again answers with the same restaurant, so a retry after a lost answer
--   never makes a second one.

-- ---------------------------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants add column create_request_id uuid;

comment on column public.restaurants.create_request_id is
  'The request that created the restaurant, once for each account (create_restaurant).';

create unique index restaurants_create_request_once
  on public.restaurants (created_by, create_request_id)
  where create_request_id is not null;

-- ---------------------------------------------------------------------------------------------
-- A name as an address
-- ---------------------------------------------------------------------------------------------

-- Letters lose their accents, "&" is "and", an apostrophe disappears and everything else between
-- words is one hyphen. A name with nothing left (one written in Bengali, say) is "restaurant".
-- At most 50 characters, which leaves room for a number behind it.
create function private.slug_from_name(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  with plain as (
    select lower(regexp_replace(
      normalize(replace(p_name, '&', ' and '), nfkd), '[\u0300-\u036f''\u2018\u2019]', '', 'g'
    )) as name
  ), words as (
    select btrim(left(btrim(regexp_replace(name, '[^a-z0-9]+', '-', 'g'), '-'), 50), '-') as slug
    from plain
  )
  select case when length(slug) >= 2 then slug else 'restaurant' end from words
$$;

revoke all on function private.slug_from_name(text)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- create_restaurant
-- ---------------------------------------------------------------------------------------------

-- { ok: true, restaurant } with the fields of get_managed_restaurants(), or
-- { ok: false, error: 'too_many_drafts' } for someone who already has three they never finished.
-- Only a real account: an anonymous session owns no restaurant.
create function public.create_restaurant(p_request_id uuid, p_name text, p_timezone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_base text;
  v_slug text;
  v_restaurant public.restaurants;
  v_try integer := 1;
begin
  if p_request_id is null then
    raise exception 'p_request_id is required' using errcode = '22023';
  end if;
  if length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]' then
    raise exception 'A restaurant''s name has 1 to 120 characters' using errcode = '22023';
  end if;
  if not private.is_valid_timezone(p_timezone) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;

  -- One at a time for each account, so that the limit and the request id hold.
  perform pg_advisory_xact_lock(hashtextextended('create_restaurant:' || v_user_id, 0));

  select * into v_restaurant
  from public.restaurants r
  where r.created_by = v_user_id and r.create_request_id = p_request_id;

  if not found then
    if (
      select count(*)
      from public.restaurant_members m
      join public.restaurants r on r.id = m.restaurant_id
      where m.user_id = v_user_id and m.role = 'owner' and r.status = 'draft'
    ) >= 3 then
      return jsonb_build_object('ok', false, 'error', 'too_many_drafts');
    end if;

    v_base := private.slug_from_name(v_name);
    v_slug := v_base;
    loop
      insert into public.restaurants (slug, name, timezone, created_by, create_request_id)
      values (v_slug, v_name, p_timezone, v_user_id, p_request_id)
      on conflict (slug) do nothing
      returning * into v_restaurant;
      exit when found;
      -- A common name gets a number, and a very common one something random.
      v_try := v_try + 1;
      v_slug := v_base || '-' || case
        when v_try <= 9 then v_try::text
        else lower(private.random_code(6))
      end;
    end loop;

    insert into public.restaurant_members (restaurant_id, user_id, role)
    values (v_restaurant.id, v_user_id, 'owner');
  end if;

  return jsonb_build_object(
    'ok', true,
    'restaurant', jsonb_build_object(
      'id', v_restaurant.id,
      'slug', v_restaurant.slug,
      'name', v_restaurant.name,
      'status', v_restaurant.status,
      'logo_path', v_restaurant.logo_path,
      'role', 'owner'
    )
  );
end;
$$;

comment on function public.create_restaurant(uuid, text, text) is
  'A draft restaurant with the signed-in person as its owner. The same request id answers with the same restaurant.';

revoke all on function public.create_restaurant(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_restaurant(uuid, text, text) to authenticated;
