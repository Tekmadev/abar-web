-- No ordering with Abar in Quebec yet (docs/OPEN_QUESTIONS.md 36, docs/DATA_MODEL.md, "Where
-- guests can order"). Restaurants there have rules for their bills, and Revenu Québec still has to
-- say what applies to orders placed through Abar. Until then a restaurant in Quebec is open with
-- its menu, its rewards and its points, and guests order from the staff or at the restaurant's own
-- link.
--
-- * private.region_takes_orders(region) is the one place that says where Abar takes orders. The
--   shared package holds the same list (REGIONS_WITHOUT_ORDERS).
-- * A trigger keeps such a restaurant on `loyalty_only`, whoever writes the row and however, and a
--   check holds it there. Every function that starts an order already refuses `loyalty_only`.
-- * There the link to order elsewhere is optional: nobody chose to send guests away.

-- ---------------------------------------------------------------------------------------------
-- Where
-- ---------------------------------------------------------------------------------------------

-- The setup form saves the two letters, but members may write the column themselves, so the name
-- counts too, however it is typed.
create function private.region_takes_orders(p_region text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select translate(lower(btrim(coalesce(p_region, ''))), 'éÉ', 'ee') not in ('qc', 'pq', 'quebec')
$$;

comment on function private.region_takes_orders(text) is
  'Whether restaurants in this province take orders through Abar. Not in Quebec, until Revenu Québec has said what applies.';

revoke all on function private.region_takes_orders(text) from public;
-- Members save their restaurant's province themselves, and the check below runs as them.
grant execute on function private.region_takes_orders(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- The hold
-- ---------------------------------------------------------------------------------------------

alter table public.restaurants drop constraint restaurants_loyalty_only_needs_order_url;

create function private.hold_ordering()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.region_takes_orders(new.region) then
    new.ordering_mode := 'loyalty_only';
  elsif tg_op = 'UPDATE'
    and not private.region_takes_orders(old.region)
    and new.ordering_mode = 'loyalty_only'
    and new.external_order_url is null
  then
    -- The province was picked by mistake, or the restaurant moved: it is as any new one again.
    new.ordering_mode := 'abar_screen';
  end if;
  return new;
end;
$$;

revoke all on function private.hold_ordering() from public;

create trigger hold_ordering
  before insert or update of region, ordering_mode, external_order_url on public.restaurants
  for each row execute function private.hold_ordering();

update public.restaurants set ordering_mode = 'loyalty_only'
where not private.region_takes_orders(region) and ordering_mode <> 'loyalty_only';

alter table public.restaurants
  add constraint restaurants_loyalty_only_needs_order_url check (
    ordering_mode <> 'loyalty_only'
    or external_order_url is not null
    or not private.region_takes_orders(region)
  ),
  add constraint restaurants_region_takes_orders check (
    ordering_mode = 'loyalty_only' or private.region_takes_orders(region)
  );

-- ---------------------------------------------------------------------------------------------
-- What the dashboard is told
-- ---------------------------------------------------------------------------------------------

-- As before, with `can_take_orders`: whether the page offers ordering at all.
create or replace function private.settings_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.status,
    'timezone', r.timezone,
    'server_time', now(),
    'can_take_orders', private.region_takes_orders(r.region),
    'takes_orders', r.ordering_mode <> 'loyalty_only',
    'order_url', r.external_order_url,
    'screens', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', d.id, 'label', d.label, 'paired_at', d.created_at, 'last_seen_at', d.last_seen_at
        ) order by d.created_at, d.id
      )
      from public.devices d
      where d.restaurant_id = r.id and d.revoked_at is null and d.auth_user_id is not null
    ), '[]'::jsonb),
    -- What deleting it would take from its guests.
    'guests', (select count(*) from public.guest_restaurants gr where gr.restaurant_id = r.id),
    'waiting_rewards', (
      select count(*) from public.rewards w
      where w.restaurant_id = r.id and w.status = 'active' and w.expires_at > now()
    )
  )
  from public.restaurants r
  where r.id = p_restaurant_id
$$;

-- As before, with `takes_orders`: the printed cards and the pages about them say what a guest can
-- do after scanning.
create or replace function private.opening_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.status,
    'opened_at', r.opened_at,
    'currency', r.currency,
    'takes_orders', r.ordering_mode <> 'loyalty_only',
    'needs', to_jsonb(private.opening_needs(r)),
    'has_draft_menu', exists (
      select 1 from public.menus m where m.restaurant_id = r.id and m.status = 'draft'
    ),
    'gift', (
      select jsonb_build_object(
        'id', o.id,
        'title', o.title,
        'description', o.reward_description,
        'min_spend_cents', o.min_spend_cents,
        'dine_in_only', o.dine_in_only,
        'expiry_days', o.expiry_days
      )
      from public.offers o
      where o.restaurant_id = r.id and o.kind = 'welcome' and o.active
    ),
    'tables', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id, 'label', t.label, 'code', q.code, 'scan_count', coalesce(q.scan_count, 0)
        ) order by t.position, t.label, t.id
      )
      from public.dining_tables t
      left join lateral (
        select c.code, c.scan_count
        from public.qr_codes c
        where c.table_id = t.id
        order by c.created_at, c.id
        limit 1
      ) q on true
      where t.restaurant_id = r.id and t.active
    ), '[]'::jsonb),
    'counter', (
      select jsonb_build_object('code', c.code, 'scan_count', c.scan_count)
      from public.qr_codes c
      where c.restaurant_id = r.id and c.kind = 'counter'
      order by c.created_at, c.id
      limit 1
    )
  )
  from public.restaurants r
  where r.id = p_restaurant_id
$$;

-- As before, except where Abar takes no orders: there ordering cannot be switched on, and the link
-- may be empty.
create or replace function public.save_ordering(
  p_restaurant_id uuid,
  p_takes_orders boolean,
  p_order_url text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_order_url, '')), '');
  v_can_take_orders boolean;
  v_before public.restaurants;
  v_after public.restaurants;
begin
  perform private.require_member(p_restaurant_id);
  if p_takes_orders is null then
    raise exception 'p_takes_orders is required' using errcode = '22023';
  end if;
  if v_url is not null and (length(v_url) > 500 or not private.is_https_url(v_url)) then
    raise exception 'The link is a whole https address' using errcode = '22023';
  end if;

  select * into v_before from public.restaurants r where r.id = p_restaurant_id for update;
  v_can_take_orders := private.region_takes_orders(v_before.region);
  if p_takes_orders and not v_can_take_orders then
    return private.settings_refusal('not_in_region');
  end if;
  if not p_takes_orders and v_url is null and v_can_take_orders then
    return private.settings_refusal('needs_link');
  end if;

  update public.restaurants r
  set
    ordering_mode = case
      when not p_takes_orders then 'loyalty_only'::public.ordering_mode
      when r.ordering_mode = 'loyalty_only' then 'abar_screen'::public.ordering_mode
      else r.ordering_mode
    end,
    external_order_url = case when p_takes_orders then null else v_url end
  where r.id = p_restaurant_id
  returning * into v_after;

  if v_after.ordering_mode <> v_before.ordering_mode then
    perform private.audit(
      p_restaurant_id, 'restaurant.ordering_changed', 'restaurants', p_restaurant_id,
      jsonb_build_object('from', v_before.ordering_mode, 'to', v_after.ordering_mode)
    );
  end if;
  return private.settings_saved(p_restaurant_id);
end;
$$;
