-- Rewards bought with points (W7, third part). Each restaurant sets several, each with a price in
-- points (Shajeed, 2026-12-18: 1,000 unless the restaurant says otherwise). A guest picks one, the
-- points come off their balance, and they hold an ordinary reward with a code that staff redeem
-- like any other.

-- ---------------------------------------------------------------------------------------------
-- The price of a reward, and what a guest paid for one
-- ---------------------------------------------------------------------------------------------

-- A reward for points is a 'custom' offer with a price, not a kind of its own: apps built before
-- this read rewards of the kinds they know. No client writes the price; the functions below do.
alter table public.offers add column points_price integer
  check (points_price between 1 and 100000);
alter table public.offers add constraint offers_points_price_is_custom
  check (points_price is null or kind = 'custom');
-- Its title says what the guest gets ("Free tiramisu"); the description may stay empty.
alter table public.offers drop constraint offers_reward_description_check;
alter table public.offers add constraint offers_reward_description_check check (
  length(btrim(reward_description)) between 1 and 300
  or (points_price is not null and reward_description = '')
);
create index offers_points_idx on public.offers (restaurant_id, points_price)
  where active and points_price is not null;

-- What the guest paid, and the app's id for the purchase, so sending it twice buys once.
alter table public.rewards add column points_spent integer check (points_spent > 0);
alter table public.rewards add column request_id uuid;
alter table public.rewards add constraint rewards_points_have_a_request
  check ((points_spent is null) = (request_id is null));
create unique index rewards_request_once on public.rewards (guest_id, request_id)
  where request_id is not null;

-- A reward keeps the words it was given with, as it keeps its rules: an owner who turns "A free
-- coffee" into "A free cake" never changes what a guest already holds. Filled in from the offer
-- whoever issues the reward.
alter table public.rewards add column title text;
alter table public.rewards add column description text;
update public.rewards rw
set title = o.title, description = o.reward_description
from public.offers o
where o.id = rw.offer_id;
alter table public.rewards alter column title set not null;
alter table public.rewards alter column description set not null;

create function private.name_reward()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select o.title, o.reward_description into new.title, new.description
  from public.offers o
  where o.id = new.offer_id;
  return new;
end;
$$;

create trigger rewards_name
  before insert on public.rewards
  for each row execute function private.name_reward();

-- A reward takes its points once.
alter table public.points_ledger add column reward_id uuid references public.rewards (id);
create unique index points_ledger_reward_once on public.points_ledger (reward_id, sign(delta))
  where reward_id is not null;

-- ---------------------------------------------------------------------------------------------
-- What a guest can get
-- ---------------------------------------------------------------------------------------------

-- PointsReward in the shared package.
create function private.points_reward_json(p_offer public.offers)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_offer.id,
    'title', p_offer.title,
    'description', p_offer.reward_description,
    'photo_path', (select i.photo_path from public.menu_items i where i.id = p_offer.reward_item_id),
    'points_price', p_offer.points_price,
    'min_spend_cents', p_offer.min_spend_cents,
    'dine_in_only', p_offer.dine_in_only,
    'valid_days', to_jsonb(p_offer.valid_days),
    'valid_time', case when p_offer.valid_start_time is not null then
      jsonb_build_object(
        'start', left(p_offer.valid_start_time::text, 5),
        'end', left(p_offer.valid_end_time::text, 5)
      )
    end,
    'expiry_days', p_offer.expiry_days
  )
$$;

-- Whether a guest can pick this offer now.
create function private.is_points_reward_open(p_offer public.offers)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_offer.points_price is not null
    and p_offer.active
    and (p_offer.starts_at is null or p_offer.starts_at <= now())
    and (p_offer.ends_at is null or p_offer.ends_at > now())
$$;

-- The caller's points at each restaurant they joined, newest visit first, with what they can get
-- for them, cheapest first (MyPoints in the shared package). With p_slug, that restaurant alone,
-- also before they joined it. A paused restaurant keeps the points and offers no rewards.
create function public.get_my_points(p_slug text default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'slug', r.slug,
      'name', r.name,
      'logo_path', r.logo_path,
      'theme', r.theme,
      'page_theme', r.page_theme,
      'status', r.status,
      'currency', r.currency,
      'timezone', r.timezone,
      'points_balance', coalesce(gr.points_balance, 0),
      'cents_per_point', nullif(private.cents_per_point(r.settings), 0),
      'rewards', case when r.status = 'live' then coalesce((
        select jsonb_agg(private.points_reward_json(o) order by o.points_price, o.created_at, o.id)
        from public.offers o
        where o.restaurant_id = r.id and private.is_points_reward_open(o)
      ), '[]'::jsonb) else '[]'::jsonb end
    ) order by gr.last_visit_at desc nulls last, gr.first_seen_at desc nulls last, r.name
  ), '[]'::jsonb)
  from public.restaurants r
  left join public.guest_restaurants gr
    on gr.restaurant_id = r.id
    and gr.guest_id = (select g.id from public.guests g where g.user_id = (select auth.uid()))
  where r.status in ('live', 'paused')
    and case when p_slug is null then gr.guest_id is not null else r.slug = lower(p_slug) end
$$;

-- ---------------------------------------------------------------------------------------------
-- Getting one
-- ---------------------------------------------------------------------------------------------

-- Takes the points and gives the reward, together or not at all: { ok: true, reward,
-- points_balance }, where reward is a row of get_my_rewards(). p_points_price is the price the
-- guest saw. The same p_request_id again answers with the same reward and takes nothing more.
-- Else { ok: false, error }: 'sign_up_needed' (as claim_welcome() says it), 'unavailable' (not offered any
-- more, or the restaurant is not live), 'price_changed' (with points_price) or 'not_enough_points'
-- (with points_balance and points_price).
create function public.claim_points_reward(
  p_offer_id uuid,
  p_points_price int,
  p_request_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
  v_offer public.offers;
  v_reward public.rewards;
  v_balance int;
  v_attempt int := 0;
begin
  if p_request_id is null then
    raise exception 'p_request_id is required' using errcode = '22023';
  end if;
  select g.id into v_guest_id from public.guests g where g.user_id = (select auth.uid());
  if v_guest_id is null or not private.is_signed_up(v_guest_id) then
    return jsonb_build_object('ok', false, 'error', 'sign_up_needed');
  end if;

  -- One purchase at a time per guest, so two taps cannot both find the points there.
  perform pg_advisory_xact_lock(hashtextextended('points_reward:' || v_guest_id, 0));

  select * into v_reward
  from public.rewards rw
  where rw.guest_id = v_guest_id and rw.request_id = p_request_id;
  if found then
    if v_reward.offer_id is distinct from p_offer_id then
      raise exception 'p_request_id belongs to another reward' using errcode = '22023';
    end if;
  else
    -- The offer stays as it is until the reward is written.
    select o.* into v_offer
    from public.offers o
    join public.restaurants r on r.id = o.restaurant_id and r.status = 'live'
    where o.id = p_offer_id
    for share of o;
    if v_offer.id is null or not private.is_points_reward_open(v_offer) then
      return jsonb_build_object('ok', false, 'error', 'unavailable');
    end if;
    if v_offer.points_price is distinct from p_points_price then
      return jsonb_build_object(
        'ok', false, 'error', 'price_changed', 'points_price', v_offer.points_price
      );
    end if;
    select gr.points_balance into v_balance
    from public.guest_restaurants gr
    where gr.guest_id = v_guest_id and gr.restaurant_id = v_offer.restaurant_id
    for update;
    if coalesce(v_balance, 0) < v_offer.points_price then
      return jsonb_build_object(
        'ok', false, 'error', 'not_enough_points', 'points_balance', coalesce(v_balance, 0),
        'points_price', v_offer.points_price
      );
    end if;

    -- A code that another active reward here has is rare (30^6 codes), as in claim_welcome().
    loop
      v_attempt := v_attempt + 1;
      begin
        insert into public.rewards (
          offer_id, guest_id, restaurant_id, code, status, issued_at, expires_at, rules_snapshot,
          points_spent, request_id
        ) values (
          v_offer.id, v_guest_id, v_offer.restaurant_id, private.random_code(6), 'active', now(),
          now() + make_interval(hours => 24 * v_offer.expiry_days),
          -- RewardRules in packages/shared, as rewardRulesFromOffer() builds it.
          jsonb_build_object(
            'kind', v_offer.kind,
            'minSpendCents', v_offer.min_spend_cents,
            'dineInOnly', v_offer.dine_in_only,
            'validDays', to_jsonb(v_offer.valid_days),
            'validTime', private.points_reward_json(v_offer) -> 'valid_time',
            'expiryDays', v_offer.expiry_days
          ),
          v_offer.points_price, p_request_id
        ) returning * into v_reward;
        exit;
      exception when unique_violation then
        if v_attempt >= 5 then
          raise;
        end if;
      end;
    end loop;

    insert into public.points_ledger (
      guest_id, restaurant_id, delta, reason, reward_id, created_by
    ) values (
      v_guest_id, v_offer.restaurant_id, -v_offer.points_price, 'redeem', v_reward.id,
      (select auth.uid())
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'reward', (select to_jsonb(m) from public.get_my_rewards() m where m.id = v_reward.id),
    'points_balance', (
      select gr.points_balance from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.restaurant_id = v_reward.restaurant_id
    )
  );
end;
$$;

-- As before, with the reward's own words, and points_spent: what the guest paid for a reward bought
-- with points, else null.
drop function public.get_my_rewards();

create function public.get_my_rewards()
returns table (
  id uuid,
  code text,
  status public.reward_status,
  issued_at timestamptz,
  expires_at timestamptz,
  redeemed_at timestamptz,
  rules_snapshot jsonb,
  title text,
  reward_description text,
  restaurant_slug text,
  restaurant_name text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  first_name text,
  currency text,
  timezone text,
  points_spent integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select rw.id, rw.code, rw.status, rw.issued_at, rw.expires_at, rw.redeemed_at,
    rw.rules_snapshot, rw.title, rw.description, r.slug, r.name, r.logo_path, r.theme,
    r.page_theme, g.first_name, r.currency, r.timezone, rw.points_spent
  from public.guests g
  join public.rewards rw on rw.guest_id = g.id
  join public.restaurants r on r.id = rw.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by (rw.status = 'active' and rw.expires_at > now()) desc, rw.issued_at desc
$$;

-- StaffReward, as before, with the reward's own words, and points_spent, so staff see what the guest
-- paid for it.
create or replace function private.staff_reward_json(p_reward public.rewards, p_timezone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_reward.id,
    'code', p_reward.code,
    'title', p_reward.title,
    'description', p_reward.description,
    'points_spent', p_reward.points_spent,
    'rules', jsonb_build_object(
      'minSpendCents', p_reward.rules_snapshot -> 'minSpendCents',
      'dineInOnly', coalesce(p_reward.rules_snapshot -> 'dineInOnly', 'false'::jsonb),
      'validDays', p_reward.rules_snapshot -> 'validDays',
      'validTime', p_reward.rules_snapshot -> 'validTime'
    ),
    'expires_at', p_reward.expires_at,
    'redeemed_at', p_reward.redeemed_at,
    'redeemed_by', s.display_name,
    'guest', jsonb_build_object(
      'first_name', g.first_name,
      'joined_at', coalesce(gr.first_seen_at, p_reward.issued_at),
      'visit_number', greatest(
        coalesce(gr.visit_count, 0)
          + case when private.is_new_visit(gr.last_visit_at, p_timezone) then 1 else 0 end,
        1
      )
    )
  )
  from public.guests g
  left join public.guest_restaurants gr
    on gr.guest_id = g.id and gr.restaurant_id = p_reward.restaurant_id
  left join public.staff s on s.id = p_reward.redeemed_by_staff_id
  where g.id = p_reward.guest_id
$$;

-- As before, with the reward's own words: what staff gave, which a reward for points has as its title.
create or replace function private.redemption_activity(
  p_restaurant_id uuid,
  p_since timestamptz,
  p_limit int,
  p_everything boolean
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'at', a.created_at,
      'result', a.result,
      'code', nullif(a.code_tried, ''),
      'staff_name', s.display_name,
      'screen', d.label,
      'reward', case when rw.points_spent is null then rw.description else rw.title end,
      'guest_first_name', g.first_name,
      'points', a.points,
      'amount_cents', a.amount_cents,
      'currency', a.currency
    ) order by a.created_at desc, a.id
  ), '[]'::jsonb)
  from (
    select *
    from (
      (
        select ra.id, ra.created_at, ra.result::text as result, ra.code_tried, ra.staff_id,
          ra.device_id, ra.reward_id, null::uuid as guest_id, null::int as points,
          null::int as amount_cents, null::text as currency
        from public.redemption_attempts ra
        where ra.restaurant_id = p_restaurant_id
          and ra.created_at >= p_since
          and (p_everything or ra.reward_id is not null)
        order by ra.created_at desc, ra.id
        limit p_limit
      )
      union all
      (
        select b.id, b.created_at,
          case when b.undone_at is null then 'points' else 'points_undone' end, null, b.staff_id,
          b.device_id, null, b.guest_id, b.points, b.amount_cents, b.currency
        from public.bills b
        where b.restaurant_id = p_restaurant_id
          and b.created_at >= p_since
        order by b.created_at desc, b.id
        limit p_limit
      )
    ) both_kinds
    order by both_kinds.created_at desc, both_kinds.id
    limit p_limit
  ) a
  left join public.staff s on s.id = a.staff_id
  left join public.devices d on d.id = a.device_id
  left join public.rewards rw on rw.id = a.reward_id
  left join public.guests g on g.id = coalesce(rw.guest_id, a.guest_id)
$$;

-- ---------------------------------------------------------------------------------------------
-- The owner's list
-- ---------------------------------------------------------------------------------------------

-- ManagedPointsReward in the shared package: the reward, whether it is offered, and how often
-- guests got it and used it.
create function private.managed_points_reward_json(p_offer public.offers)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.points_reward_json(p_offer) || jsonb_build_object(
    'active', p_offer.active,
    'claimed_count', count(rw.id),
    'redeemed_count', count(rw.id) filter (where rw.status = 'redeemed')
  )
  from (select 1) one
  left join public.rewards rw on rw.offer_id = p_offer.id
$$;

-- The points reward of a restaurant the caller runs, or null, locked while it changes.
create function private.managed_points_reward(p_reward_id uuid)
returns public.offers
language sql
volatile
security definer
set search_path = ''
as $$
  select o.*
  from public.offers o
  where o.id = p_reward_id
    and o.points_price is not null
    and not private.is_anonymous_session()
    and private.is_member(o.restaurant_id)
  for update
$$;

-- Whether a restaurant offers as many points rewards as it can (MAX_POINTS_REWARDS). One change at
-- a time per restaurant, so two people adding at once cannot pass the limit.
create function private.points_rewards_full(p_restaurant_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('points_rewards:' || p_restaurant_id, 0));
  return (
    select count(*) from public.offers o
    where o.restaurant_id = p_restaurant_id and o.active and o.points_price is not null
  ) >= 20;
end;
$$;

-- The Rewards page: { currency, timezone, cents_per_point, rewards }, the ones on offer first,
-- cheapest first.
create function public.get_points_rewards(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return (
    select jsonb_build_object(
      'currency', r.currency,
      'timezone', r.timezone,
      'cents_per_point', nullif(private.cents_per_point(r.settings), 0),
      'rewards', coalesce((
        select jsonb_agg(
          private.managed_points_reward_json(o)
          order by o.active desc, o.points_price, o.created_at, o.id
        )
        from public.offers o
        where o.restaurant_id = r.id and o.points_price is not null
      ), '[]'::jsonb)
    )
    from public.restaurants r
    where r.id = p_restaurant_id
  );
end;
$$;

-- Adds a points reward (p_reward_id null) or changes one: { ok: true, reward } or { ok: false,
-- error }: 'not_found', 'invalid_title' (1 to 80 characters), 'invalid_details' (up to 300),
-- 'invalid_price' (1 to 100000 points), 'invalid_min_spend' (up to 5000.00), 'invalid_days',
-- 'invalid_expiry' (1 to 365 days) or 'too_many' (20 on offer). p_title is what the guest gets, in
-- the owner's words; p_details may be empty. Every change is in the audit log (offers_audit), and
-- rewards guests already hold stay as they were.
create function public.save_points_reward(
  p_restaurant_id uuid,
  p_reward_id uuid,
  p_title text,
  p_details text,
  p_points_price int,
  p_min_spend_cents int,
  p_dine_in_only boolean,
  p_valid_days smallint[],
  p_expiry_days int
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_details text := btrim(regexp_replace(coalesce(p_details, ''), '\s+', ' ', 'g'));
  -- Every day of the week is the same as no rule about days.
  v_days smallint[] := case
    when p_valid_days @> array[0, 1, 2, 3, 4, 5, 6]::smallint[] then null else p_valid_days
  end;
  v_offer public.offers;
begin
  perform private.require_member(p_restaurant_id);
  if length(v_title) not between 1 and 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_title');
  elsif length(v_details) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_details');
  elsif p_points_price is null or p_points_price not between 1 and 100000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_price');
  elsif p_min_spend_cents is not null and p_min_spend_cents not between 1 and 500000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_min_spend');
  elsif v_days is not null and not coalesce(
    cardinality(v_days) > 0
      and v_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
      and cardinality(v_days) = (select count(distinct d) from unnest(v_days) d),
    false
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_days');
  elsif p_expiry_days is null or p_expiry_days not between 1 and 365 then
    return jsonb_build_object('ok', false, 'error', 'invalid_expiry');
  end if;

  if p_reward_id is null then
    if private.points_rewards_full(p_restaurant_id) then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    insert into public.offers (
      restaurant_id, kind, title, reward_description, points_price, min_spend_cents,
      dine_in_only, valid_days, expiry_days
    ) values (
      p_restaurant_id, 'custom', v_title, v_details, p_points_price, p_min_spend_cents,
      coalesce(p_dine_in_only, false), v_days, p_expiry_days
    ) returning * into v_offer;
  else
    v_offer := private.managed_points_reward(p_reward_id);
    if v_offer.id is null or v_offer.restaurant_id <> p_restaurant_id then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    update public.offers
    set title = v_title,
      reward_description = v_details,
      points_price = p_points_price,
      min_spend_cents = p_min_spend_cents,
      dine_in_only = coalesce(p_dine_in_only, false),
      valid_days = v_days,
      expiry_days = p_expiry_days
    where id = v_offer.id
    returning * into v_offer;
  end if;
  return jsonb_build_object('ok', true, 'reward', private.managed_points_reward_json(v_offer));
end;
$$;

-- Stops offering a points reward, or offers it again: { ok: true, reward } or { ok: false, error }:
-- 'not_found' or 'too_many'. Guests who already have it can still use it.
create function public.set_points_reward_active(p_reward_id uuid, p_active boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_offer public.offers := private.managed_points_reward(p_reward_id);
begin
  if p_active is null then
    raise exception 'p_active is required' using errcode = '22023';
  end if;
  if v_offer.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_offer.active <> p_active then
    if p_active and private.points_rewards_full(v_offer.restaurant_id) then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    update public.offers set active = p_active where id = v_offer.id returning * into v_offer;
  end if;
  return jsonb_build_object('ok', true, 'reward', private.managed_points_reward_json(v_offer));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Comments and function privileges
-- ---------------------------------------------------------------------------------------------

comment on column public.offers.points_price is
  'What the reward costs in points, for a reward guests buy with them; null for every other offer. per_guest_limit does not apply to these: the points are the limit.';
comment on column public.rewards.points_spent is
  'What the guest paid in points; null for a reward that was given.';
comment on function public.get_my_points(text) is
  'The caller''s points at each restaurant they joined, and the rewards they can get for them. With p_slug, that restaurant alone, joined or not.';
comment on function public.claim_points_reward(uuid, int, uuid) is
  'Buys a reward with the caller''s points, once per request: takes the points and gives the reward, together.';
comment on function public.get_my_rewards() is
  'The signed-in diner''s rewards at live and paused restaurants, with the words they were given with and the restaurant''s name, colors, currency and time zone. Usable ones first, then newest first. Empty without a guest profile.';
comment on function public.get_points_rewards(uuid) is
  'A restaurant''s rewards for points, on offer or not, with how often guests got and used each. Owners and managers only.';
comment on function public.save_points_reward(uuid, uuid, text, text, int, int, boolean, smallint[], int) is
  'Adds or changes a reward guests buy with points. Owners and managers only.';
comment on function public.set_points_reward_active(uuid, boolean) is
  'Stops offering a reward for points, or offers it again. Owners and managers only.';

revoke all on function private.name_reward() from public, anon, authenticated, service_role;
revoke all on function private.points_reward_json(public.offers)
  from public, anon, authenticated, service_role;
revoke all on function private.is_points_reward_open(public.offers)
  from public, anon, authenticated, service_role;
revoke all on function private.managed_points_reward_json(public.offers)
  from public, anon, authenticated, service_role;
revoke all on function private.managed_points_reward(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.points_rewards_full(uuid)
  from public, anon, authenticated, service_role;

revoke all on function public.get_my_points(text) from public, anon, authenticated, service_role;
revoke all on function public.claim_points_reward(uuid, int, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_rewards() from public, anon, authenticated, service_role;
revoke all on function public.get_points_rewards(uuid) from public, anon, authenticated, service_role;
revoke all on function public.save_points_reward(uuid, uuid, text, text, int, int, boolean, smallint[], int)
  from public, anon, authenticated, service_role;
revoke all on function public.set_points_reward_active(uuid, boolean)
  from public, anon, authenticated, service_role;

grant execute on function public.get_my_points(text) to authenticated;
grant execute on function public.claim_points_reward(uuid, int, uuid) to authenticated;
grant execute on function public.get_my_rewards() to authenticated;
grant execute on function public.get_points_rewards(uuid) to authenticated;
grant execute on function public.save_points_reward(uuid, uuid, text, text, int, int, boolean, smallint[], int)
  to authenticated;
grant execute on function public.set_points_reward_active(uuid, boolean) to authenticated;
