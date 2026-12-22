-- The welcome gift comes right after a guest's first order, on the website or in the app (Shajeed,
-- 2026-12-22; docs/OPEN_QUESTIONS.md, Q131). Until now a guest claimed it before ordering, with
-- claim_welcome(), which goes away here. See docs/DATA_MODEL.md, "What a first order gives".
--
-- * The server gives it, when the kitchen accepts the order: a cancelled order gives none. In a
--   group round everyone who had something gets their own. One per phone number per restaurant.
-- * A first bill counts as a first order too: a guest who orders with a waiter gets the gift when
--   staff scan their account's code and type the bill (add_bill). So a restaurant that takes no
--   orders through Abar can give one.
-- * It goes to a guest who has signed up with a first name, a phone and an email. An account without
--   an email keeps its orders and points, and its gift waits until the email is there.
-- * It is for the next visit: rewards.starts_at says from when, by the rule that counts visits.
-- * An order placed without an account offers its gift and its points on its page
--   (get_my_order_perks), and signing up there gives both (claim_order_perks).

-- ---------------------------------------------------------------------------------------------
-- rewards: the order or bill that earned it, and from when it can be used
-- ---------------------------------------------------------------------------------------------

alter table public.bills
  add constraint bills_id_restaurant_id_key unique (id, restaurant_id);

alter table public.rewards
  -- The order, or the bill, a welcome gift came from; null for the ones given before this, and for
  -- other rewards.
  add column order_id uuid,
  add column bill_id uuid,
  -- Null: from the moment it was given.
  add column starts_at timestamptz,
  add constraint rewards_order_id_restaurant_id_fkey foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete set null (order_id),
  add constraint rewards_bill_id_restaurant_id_fkey foreign key (bill_id, restaurant_id)
    references public.bills (id, restaurant_id) on delete set null (bill_id),
  add constraint rewards_order_or_bill check (order_id is null or bill_id is null),
  add constraint rewards_starts_before_expiry check (starts_at < expires_at);

create index rewards_order_idx on public.rewards (order_id, restaurant_id) where order_id is not null;
create index rewards_bill_idx on public.rewards (bill_id, restaurant_id) where bill_id is not null;

-- When a guest who was here at p_visit_at is on their next visit: the moment private.is_new_visit()
-- turns true.
create function private.next_visit_at(p_visit_at timestamptz, p_timezone text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select greatest(
    p_visit_at + interval '4 hours',
    ((p_visit_at at time zone p_timezone)::date + 1)::timestamp at time zone p_timezone
  )
$$;

-- As in 20261218180000_staff_redeem, and a reward for the next visit waits for it.
create or replace function private.reward_refusal(p_reward public.rewards, p_timezone text)
returns public.redemption_result
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone p_timezone;
  v_day int := extract(dow from v_local)::int;
  v_minutes int := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_days int[];
  v_start int := private.minutes_of_day(p_reward.rules_snapshot #>> '{validTime,start}');
  v_end int := private.minutes_of_day(p_reward.rules_snapshot #>> '{validTime,end}');
begin
  if p_reward.status = 'redeemed' then
    return 'already_redeemed';
  elsif p_reward.status = 'void' then
    return 'void';
  elsif p_reward.status = 'expired' or p_reward.expires_at <= now() then
    return 'expired';
  elsif p_reward.starts_at > now() then
    return 'not_valid_now';
  end if;

  if jsonb_typeof(p_reward.rules_snapshot -> 'validDays') = 'array' then
    select array_agg(d::int) into v_days
    from jsonb_array_elements_text(p_reward.rules_snapshot -> 'validDays') d;
  end if;
  if v_start is null or v_end is null then
    if v_days is not null and not (v_day = any (v_days)) then
      return 'not_valid_now';
    end if;
  elsif not private.in_weekly_window(v_day, v_minutes, v_days, v_start, v_end) then
    return 'not_valid_now';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Giving the gift
-- ---------------------------------------------------------------------------------------------

-- The welcome gift a restaurant gives now, or no row.
create function private.open_welcome_offer(p_restaurant_id uuid)
returns setof public.offers
language sql
stable
security definer
set search_path = ''
as $$
  select o.*
  from public.offers o
  join public.restaurants r on r.id = o.restaurant_id and r.status in ('live', 'paused')
  where o.restaurant_id = p_restaurant_id
    and o.kind = 'welcome'
    and o.active
    and (o.starts_at is null or o.starts_at <= now())
    and (o.ends_at is null or o.ends_at > now())
  limit 1
$$;

-- The welcome gift a phone number had at a restaurant, whatever became of it, or no row: one per
-- number, on whichever account. One taken back with its order (void) does not count.
create function private.welcome_reward_of(p_guest_id uuid, p_restaurant_id uuid)
returns setof public.rewards
language sql
stable
security definer
set search_path = ''
as $$
  select rw.*
  from public.guests me
  join public.guests g on g.phone_e164 = me.phone_e164
  join public.rewards rw on rw.guest_id = g.id
  join public.offers o on o.id = rw.offer_id and o.restaurant_id = rw.restaurant_id
  where me.id = p_guest_id
    and rw.restaurant_id = p_restaurant_id
    and rw.status <> 'void'
    and o.kind = 'welcome'
  order by (rw.guest_id = p_guest_id) desc, rw.issued_at desc
  limit 1
$$;

-- Whether a guest has all a gift asks for: the accepted terms and an email. (Every guest has a
-- first name and a confirmed phone.)
create function private.can_get_gift(p_guest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.guests g where g.id = p_guest_id and g.email is not null)
    and private.is_signed_up(p_guest_id)
$$;

-- What may earn a guest a restaurant's gift, by restaurant: the orders the kitchen took, theirs or a
-- group round they had something in, and the bills staff typed for them.
create function private.gift_earners(p_guest_id uuid)
returns table (
  restaurant_id uuid, order_id uuid, bill_id uuid, table_id uuid, earned_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.restaurant_id, o.id, null::uuid, o.table_id, o.created_at
  from public.orders o
  where o.guest_id = p_guest_id
    and o.group_id is null
    and o.status in ('accepted', 'preparing', 'ready', 'served')
  union all
  select o.restaurant_id, o.id, null::uuid, o.table_id, o.created_at
  from public.orders o
  where o.id in (
      select rm.order_id
      from private.group_members m
      join private.group_round_members rm on rm.member_id = m.id
      where m.guest_id = p_guest_id
    )
    and o.status in ('accepted', 'preparing', 'ready', 'served')
    and exists (select 1 from private.group_round_parts(o.id) p where p.guest_id = p_guest_id)
  union all
  select b.restaurant_id, null::uuid, b.id, null::uuid, b.created_at
  from public.bills b
  where b.guest_id = p_guest_id and b.undone_at is null
$$;

-- One at a time per phone number and restaurant, so two orders at once give one gift. Whoever may give
-- one takes this before it writes the guest's row at the restaurant, so that two never wait for each
-- other.
create function private.lock_welcome_gift(p_guest_id uuid, p_restaurant_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(
    'welcome_gift:' || p_restaurant_id || ':' || g.phone_e164, 0
  ))
  from public.guests g
  where g.id = p_guest_id
$$;

-- Gives a guest the restaurant's welcome gift when it is due: they have an accepted order or a bill
-- there, all it asks for, and no gift yet. Else nothing. Whatever may make it due calls this.
create function private.give_welcome_gift(p_guest_id uuid, p_restaurant_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_offer public.offers;
  v_earner record;
  v_starts_at timestamptz;
  v_reward_id uuid;
  v_attempt int := 0;
begin
  select * into v_offer from private.open_welcome_offer(p_restaurant_id);
  if v_offer.id is null or not private.can_get_gift(p_guest_id) then
    return;
  end if;

  perform private.lock_welcome_gift(p_guest_id, p_restaurant_id);
  if exists (select 1 from private.welcome_reward_of(p_guest_id, p_restaurant_id)) then
    return;
  end if;
  -- The latest one, so that the next visit is counted from there. An order before a bill typed for it.
  select e.* into v_earner
  from private.gift_earners(p_guest_id) e
  where e.restaurant_id = p_restaurant_id
  order by e.earned_at desc, e.order_id nulls last, e.bill_id
  limit 1;
  if not found then
    return;
  end if;

  insert into public.guest_restaurants (guest_id, restaurant_id, source_qr_code)
  select p_guest_id, p_restaurant_id, (
    select q.code from public.qr_codes q
    where q.table_id = v_earner.table_id and q.restaurant_id = p_restaurant_id
    order by q.created_at desc, q.code
    limit 1
  )
  on conflict (guest_id, restaurant_id) do nothing;

  select private.next_visit_at(v_earner.earned_at, r.timezone) into strict v_starts_at
  from public.restaurants r
  where r.id = p_restaurant_id;

  -- A code unique among the restaurant's active rewards. A clash is rare (30^6 codes), so a few
  -- tries are plenty.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.rewards (
        offer_id, guest_id, restaurant_id, order_id, bill_id, code, status, issued_at, starts_at,
        expires_at, rules_snapshot
      ) values (
        v_offer.id, p_guest_id, p_restaurant_id, v_earner.order_id, v_earner.bill_id,
        private.random_code(6), 'active', now(), v_starts_at,
        -- Its days count from when it can be used.
        greatest(now(), v_starts_at) + make_interval(hours => 24 * v_offer.expiry_days),
        -- RewardRules in packages/shared, as rewardRulesFromOffer() builds it.
        jsonb_build_object(
          'kind', v_offer.kind,
          'minSpendCents', v_offer.min_spend_cents,
          'dineInOnly', v_offer.dine_in_only,
          'validDays', to_jsonb(v_offer.valid_days),
          'validTime', case
            when v_offer.valid_start_time is null then null
            else jsonb_build_object(
              'start', left(v_offer.valid_start_time::text, 5),
              'end', left(v_offer.valid_end_time::text, 5)
            )
          end,
          'expiryDays', v_offer.expiry_days
        )
      )
      returning id into v_reward_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;

  -- The welcome message, when the restaurant's welcome automation is on. Sending (W8) checks
  -- consent, quiet hours and the channel; until then it waits here as scheduled.
  insert into public.messages (guest_id, restaurant_id, automation_id, template_key, payload, dedupe_key)
  select p_guest_id, p_restaurant_id, a.id, 'welcome', jsonb_build_object('reward_id', v_reward_id),
    'welcome:' || v_reward_id
  from public.automations a
  where a.restaurant_id = p_restaurant_id and a.kind = 'welcome' and a.enabled
  on conflict (dedupe_key) do nothing;
end;
$$;

-- An order the kitchen takes, or a taken one that becomes a guest's (claim_order_perks,
-- redeem_merge_ticket).
create function private.order_earns_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
begin
  -- An order that becomes a guest's also counts what their bills gave (orders_got_guest, which fires
  -- after this). A bill takes their bills' lock before the gift's, so this does too: else a guest
  -- signing in while staff type their bill would wait for it, and it for them.
  if old.guest_id is null and new.guest_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('bill:' || new.restaurant_id || new.guest_id, 0)
    );
  end if;
  for v_guest_id in
    select new.guest_id where new.group_id is null and new.guest_id is not null
    union
    select p.guest_id
    from private.group_round_parts(new.id) p
    where new.group_id is not null and p.guest_id is not null
    order by 1
  loop
    perform private.give_welcome_gift(v_guest_id, new.restaurant_id);
  end loop;
  return null;
end;
$$;

create trigger orders_earn_gift
  after update of status, guest_id on public.orders
  for each row when (
    new.status in ('accepted', 'preparing', 'ready', 'served')
    and (old.status = 'new' or (old.guest_id is null and new.guest_id is not null))
  )
  execute function private.order_earns_gift();

-- A bill staff type for a guest.
create function private.bill_earns_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.give_welcome_gift(new.guest_id, new.restaurant_id);
  return null;
end;
$$;

create trigger bills_earn_gift
  after insert on public.bills
  for each row when (new.guest_id is not null)
  execute function private.bill_earns_gift();

-- add_bill() writes the bill, which gives the gift, and then what the bill took off the guest's
-- orders. The kitchen accepting one of those orders at this moment has the order in hand first and
-- asks for the gift after, so the two would wait for each other. Therefore a bill takes hold of the
-- orders before it is written. (scripts/redeem-race.mjs plays it.)
create function private.bill_holds_orders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.orders o
  where o.id in (
    select b.order_id from private.orders_for_bill(new.guest_id, new.restaurant_id, true) b
  )
  order by o.id
  for key share;
  return new;
end;
$$;

create trigger bills_hold_orders
  before insert on public.bills
  for each row when (new.guest_id is not null)
  execute function private.bill_holds_orders();

-- An order cancelled after the kitchen took it, or a bill staff take back, takes back the gift it
-- gave, unless that was used. Another order or bill of the guest's there may give it instead.
create function private.earner_takes_gift_back()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
begin
  for v_guest_id in
    update public.rewards rw
    set status = 'void'
    where case tg_table_name when 'orders' then rw.order_id else rw.bill_id end = new.id
      and rw.restaurant_id = new.restaurant_id
      and rw.status = 'active'
    returning rw.guest_id
  loop
    perform private.give_welcome_gift(v_guest_id, new.restaurant_id);
  end loop;
  return null;
end;
$$;

create trigger orders_take_gift_back
  after update of status on public.orders
  for each row when (new.status = 'cancelled' and old.status not in ('new', 'cancelled'))
  execute function private.earner_takes_gift_back();

create trigger bills_take_gift_back
  after update of undone_at on public.bills
  for each row when (old.undone_at is null and new.undone_at is not null)
  execute function private.earner_takes_gift_back();

-- A guest who now has all a gift asks for gets the ones their orders and bills earned before.
create function private.give_waiting_gifts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid := case tg_table_name
    when 'guests' then (to_jsonb(new) ->> 'id')::uuid
    else (to_jsonb(new) ->> 'guest_id')::uuid
  end;
  v_restaurant_id uuid;
begin
  if private.can_get_gift(v_guest_id) then
    for v_restaurant_id in
      select distinct e.restaurant_id from private.gift_earners(v_guest_id) e order by 1
    loop
      perform private.give_welcome_gift(v_guest_id, v_restaurant_id);
    end loop;
  end if;
  return null;
end;
$$;

create trigger guests_email_gives_gifts
  after update of email on public.guests
  for each row when (old.email is null and new.email is not null)
  execute function private.give_waiting_gifts();

create trigger legal_acceptances_give_gifts
  after insert on public.legal_acceptances
  for each row execute function private.give_waiting_gifts();

drop function public.claim_welcome(text, text, text[], text);

-- ---------------------------------------------------------------------------------------------
-- What an order's page says, and claiming an order
-- ---------------------------------------------------------------------------------------------

-- The welcome gift of an order as its guest reads about it (OrderPerks in the shared package), or
-- null when the order gives none. p_guest_id is the caller's guest profile, null without one.
create function private.order_gift_json(p_order public.orders, p_guest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_reward public.rewards;
  v_offer public.offers;
begin
  if p_order.id is null or p_order.status = 'cancelled' then
    return null;
  end if;
  if p_order.group_id is null and p_order.guest_id is null then
    if p_order.created_at <= now() - private.order_claim_time() then
      return null;
    end if;
  elsif p_guest_id is null or not (
    p_order.guest_id is not distinct from p_guest_id and p_order.group_id is null
    or exists (select 1 from private.group_round_parts(p_order.id) p where p.guest_id = p_guest_id)
  ) then
    return null;
  end if;

  if p_guest_id is not null then
    select * into v_reward from private.welcome_reward_of(p_guest_id, p_order.restaurant_id);
    if v_reward.id is not null then
      return case when v_reward.guest_id = p_guest_id and v_reward.order_id = p_order.id then
        jsonb_build_object(
          'state', 'given',
          'title', v_reward.title,
          'reward_description', v_reward.description,
          'reward_id', v_reward.id
        )
      end;
    end if;
  end if;

  select * into v_offer from private.open_welcome_offer(p_order.restaurant_id);
  if v_offer.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'state', case
      when p_order.status = 'new' and (p_order.guest_id is not null or p_order.group_id is not null)
        and private.can_get_gift(p_guest_id)
      then 'coming'
      else 'offered'
    end,
    'title', v_offer.title,
    'reward_description', v_offer.reward_description,
    'reward_id', null
  );
end;
$$;

-- OrderPerks: the gift and the points of an order, and what the caller still has to do for the ones
-- on offer. Null when the order has neither.
create function private.order_perks_json(p_order public.orders, p_guest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_gift jsonb := private.order_gift_json(p_order, p_guest_id);
  v_points jsonb := private.order_points_json(p_order, p_guest_id);
begin
  if v_gift is null and v_points is null then
    return null;
  end if;
  return jsonb_build_object(
    'needs', case
      when v_gift ->> 'state' is distinct from 'offered'
        and v_points ->> 'state' is distinct from 'offered'
      then null
      when p_guest_id is null or not private.is_signed_up(p_guest_id) then 'sign_up'
      when v_gift ->> 'state' = 'offered' and not private.can_get_gift(p_guest_id) then 'email'
      else 'claim'
    end,
    'gift', v_gift,
    'points', v_points
  );
end;
$$;

create function public.get_my_order_perks(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.order_perks_json(o, g.id)
  from public.orders o
  left join public.guests g on g.user_id = (select auth.uid())
  where o.id = p_order_id
    and (
      o.user_id = (select auth.uid())
      or exists (select 1 from private.group_round_parts(o.id) p where p.guest_id = g.id)
    )
$$;

comment on function public.get_my_order_perks(uuid) is
  'What one of the caller''s own orders gives them (OrderPerks): { needs, gift, points }, or null when it gives nothing or is not theirs. gift: the restaurant''s welcome gift, { state, title, reward_description, reward_id }; offered, coming (once the kitchen accepts the order) or given. points: { state, points, points_balance, reward }; offered, coming (once it is served), given or billed (a bill typed on this visit counted the order already). needs: what the caller must do for what is offered: sign_up (complete_sign_up), email (save_my_email) or claim (claim_order_perks alone); null when nothing is. Any account, anonymous sessions too.';

-- { ok: true, perks: OrderPerks | null }: null when the phone number had the gift before and there
-- are no points. Else { ok: false, error }: 'sign_up_needed', or 'unavailable' (not theirs, cancelled,
-- too long ago, or it gives nothing).
create function public.claim_order_perks(
  p_order_id uuid,
  p_source text,
  p_promo_wording_versions text[] default null,
  p_qr_code text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_guest_id uuid;
  v_order public.orders;
  v_wordings public.consent_wordings[];
  v_wording public.consent_wordings;
begin
  if p_source is null or p_source not in ('web_claim', 'app_claim') then
    raise exception 'Claim source % is not allowed', coalesce(p_source, 'null')
      using errcode = '22023', hint = 'Use web_claim or app_claim.';
  end if;

  -- The offers box: the wording of each channel it covers. Checked before anything is written.
  if cardinality(p_promo_wording_versions) > 0 then
    select array_agg(w order by w.channel) into v_wordings
    from public.consent_wordings w
    where w.version = any (p_promo_wording_versions);
    if coalesce(cardinality(v_wordings), 0) <> cardinality(p_promo_wording_versions)
      or (select count(distinct w.channel) from unnest(v_wordings) w) <> cardinality(v_wordings)
      or exists (select 1 from unnest(v_wordings) w where w.channel not in ('sms', 'email'))
    then
      raise exception 'The offers box takes one known text or email wording per channel'
        using errcode = '22023';
    end if;
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  if v_guest_id is null or not private.is_signed_up(v_guest_id) then
    return jsonb_build_object('ok', false, 'error', 'sign_up_needed');
  end if;

  -- The guest's bills there first (as undo_bill() does), then the order, so that a bill or staff
  -- moving it at this moment and this call count it once between them.
  perform pg_advisory_xact_lock(hashtextextended('bill:' || o.restaurant_id || v_guest_id, 0))
  from public.orders o
  where o.id = p_order_id and o.user_id = v_user_id;
  select o.* into v_order
  from public.orders o
  where o.id = p_order_id and o.user_id = v_user_id
  for no key update;
  if private.order_perks_json(v_order, v_guest_id) is null then
    return jsonb_build_object('ok', false, 'error', 'unavailable');
  end if;

  perform private.lock_welcome_gift(v_guest_id, v_order.restaurant_id);
  -- The code they scanned to get here counts only when it is this restaurant's.
  insert into public.guest_restaurants (guest_id, restaurant_id, source_qr_code)
  values (v_guest_id, v_order.restaurant_id, (
    select q.code from public.qr_codes q
    where q.code = private.normalize_qr_code(p_qr_code) and q.restaurant_id = v_order.restaurant_id
  ))
  on conflict (guest_id, restaurant_id) do nothing;

  -- A ticked box is recorded every time it is ticked. An unticked box records nothing, so it
  -- never takes back a choice made before.
  if v_wordings is not null then
    foreach v_wording in array v_wordings loop
      insert into public.consents (
        guest_id, restaurant_id, channel, granted, wording_version, wording_text_hash, source
      ) values (
        v_guest_id, v_order.restaurant_id, v_wording.channel, true, v_wording.version,
        v_wording.body_sha256, p_source::public.consent_source
      );
    end loop;
  end if;

  if v_order.guest_id is null and v_order.group_id is null then
    update public.orders o
    set guest_id = v_guest_id
    where o.id = v_order.id
    returning o.* into v_order;
  else
    -- Theirs already, but the restaurant may have added its gift since.
    perform private.give_welcome_gift(v_guest_id, v_order.restaurant_id);
  end if;
  return jsonb_build_object('ok', true, 'perks', private.order_perks_json(v_order, v_guest_id));
end;
$$;

comment on function public.claim_order_perks(uuid, text, text[], text) is
  'Makes an order placed before signing up the caller''s, within 12 hours, and gives what it earns: the welcome gift once the kitchen accepts it, the points once it is served, less what a bill typed on the same visit gave already. The same order again answers the same and gives nothing more. p_promo_wording_versions: the wordings of the ticked offers box, one per channel (sms, email); null or empty when unticked. p_qr_code: the code scanned on the way there. Needs a finished sign-up. Sources: web_claim, app_claim.';

-- ---------------------------------------------------------------------------------------------
-- What guests and staff see of a reward
-- ---------------------------------------------------------------------------------------------

-- As in 20261220090000_points_rewards, with starts_at.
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
  points_spent integer,
  starts_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select rw.id, rw.code, rw.status, rw.issued_at, rw.expires_at, rw.redeemed_at,
    rw.rules_snapshot, rw.title, rw.description, r.slug, r.name, r.logo_path, r.theme,
    r.page_theme, g.first_name, r.currency, r.timezone, rw.points_spent, rw.starts_at
  from public.guests g
  join public.rewards rw on rw.guest_id = g.id
  join public.restaurants r on r.id = rw.restaurant_id
  where g.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by (rw.status = 'active' and rw.expires_at > now()) desc, rw.issued_at desc
$$;

comment on function public.get_my_rewards() is
  'The signed-in diner''s rewards at live and paused restaurants, with the words they were given with and the restaurant''s name, colors, currency and time zone. starts_at: from when it can be used, for a welcome gift, which is for the next visit; null for at once. Usable ones first, then newest first. Empty without a guest profile.';

-- As in 20261220090000_points_rewards, with starts_at.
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
    'starts_at', p_reward.starts_at,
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

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.next_visit_at(timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function private.open_welcome_offer(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.welcome_reward_of(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.can_get_gift(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.lock_welcome_gift(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.gift_earners(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.give_welcome_gift(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.order_earns_gift()
  from public, anon, authenticated, service_role;
revoke all on function private.bill_earns_gift()
  from public, anon, authenticated, service_role;
revoke all on function private.bill_holds_orders()
  from public, anon, authenticated, service_role;
revoke all on function private.earner_takes_gift_back()
  from public, anon, authenticated, service_role;
revoke all on function private.give_waiting_gifts()
  from public, anon, authenticated, service_role;
revoke all on function private.order_gift_json(public.orders, uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.order_perks_json(public.orders, uuid)
  from public, anon, authenticated, service_role;

revoke all on function public.get_my_order_perks(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.claim_order_perks(uuid, text, text[], text)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_rewards() from public, anon, authenticated, service_role;
grant execute on function public.get_my_order_perks(uuid) to authenticated;
grant execute on function public.claim_order_perks(uuid, text, text[], text) to authenticated;
grant execute on function public.get_my_rewards() to authenticated;
