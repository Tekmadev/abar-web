-- W8c: a gift for a guest's birthday, and a restaurant's own switch for reminders
-- (docs/DATA_MODEL.md, "Birthday gifts" and "Reminders").
--
-- An owner sets the gift on the Rewards page. A week before a guest's birthday the database gives it
-- to those who have been at the restaurant, once a year, and their phone hears about it like any
-- other reward's news. While a restaurant has no active birthday offer, nobody gets one.

-- One at a time: the one guests get now.
create unique index offers_one_active_birthday
  on public.offers (restaurant_id) where active and kind = 'birthday';

-- ---------------------------------------------------------------------------------------------
-- Giving it
-- ---------------------------------------------------------------------------------------------

-- The first birthday on or after a day. Someone born on February 29 has theirs on the 28th in the
-- years between.
create function private.next_birthday(p_month integer, p_day integer, p_from date)
returns date
language sql
immutable
set search_path = ''
as $$
  select min(b.day)
  from generate_series(0, 1) n
  cross join lateral (
    select make_date(extract(year from p_from)::int + n, p_month, 1) as first
  ) m
  cross join lateral (
    select least(m.first + p_day - 1, (m.first + interval '1 month')::date - 1) as day
  ) b
  where b.day >= p_from
$$;

-- RewardRules in packages/shared, as rewardRulesFromOffer() builds it.
create function private.offer_rules(p_offer public.offers)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'kind', p_offer.kind,
    'minSpendCents', p_offer.min_spend_cents,
    'dineInOnly', p_offer.dine_in_only,
    'validDays', to_jsonb(p_offer.valid_days),
    'validTime', case
      when p_offer.valid_start_time is not null then jsonb_build_object(
        'start', left(p_offer.valid_start_time::text, 5),
        'end', left(p_offer.valid_end_time::text, 5)
      )
    end,
    'expiryDays', p_offer.expiry_days
  )
$$;

-- Gives the birthday gifts that are due at p_now and says how many. Its own function so that tests
-- can choose the moment.
create function private.give_birthday_gifts(p_now timestamptz, p_limit integer)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- How long before the birthday: time to plan the evening, and to come on the day itself.
  c_days_before constant int := 7;
  -- Once a year. Less than a year, since the week before moves with the calendar, and long enough
  -- that changing the birthday on the account brings no second gift.
  c_once_in constant interval := interval '300 days';
  v_offer public.offers;
  v_due record;
  v_given int := 0;
  v_attempt int;
begin
  -- Two servers at once would both work out the same guests: the second has nothing to do.
  if not pg_try_advisory_xact_lock(hashtextextended('birthday_gifts', 0)) then
    return 0;
  end if;

  for v_due in
    select o.id as offer_id, g.id as guest_id, r.timezone, b.day as birthday
    from public.offers o
    join public.restaurants r on r.id = o.restaurant_id and r.status = 'live'
    -- They have been there: an order the kitchen took, or a bill.
    join public.guest_restaurants gr on gr.restaurant_id = r.id and gr.visit_count > 0
    join public.guests g on g.id = gr.guest_id and g.birthday_month is not null
    cross join lateral (select (p_now at time zone r.timezone)::date as today) t
    cross join lateral (
      select private.next_birthday(g.birthday_month, g.birthday_day, t.today) as day
    ) b
    where o.kind = 'birthday'
      and o.active
      and private.has_feature(r.id, 'automations')
      and b.day - t.today <= c_days_before
      and not exists (
        select 1
        from public.rewards w
        join public.offers k on k.id = w.offer_id and k.kind = 'birthday'
        where w.guest_id = g.id
          and w.restaurant_id = r.id
          and w.issued_at > p_now - c_once_in
      )
    order by b.day, g.id, r.id
    limit least(greatest(coalesce(p_limit, 0), 0), 500)
  loop
    select * into strict v_offer from public.offers where id = v_due.offer_id;
    v_attempt := 0;
    -- A code unique among the restaurant's active rewards. A clash is rare (30^6 codes), so a few
    -- tries are plenty.
    loop
      v_attempt := v_attempt + 1;
      begin
        insert into public.rewards (
          offer_id, guest_id, restaurant_id, code, status, issued_at, expires_at, rules_snapshot
        ) values (
          v_offer.id, v_due.guest_id, v_offer.restaurant_id, private.random_code(6), 'active', p_now,
          -- Its days count from the birthday, and the last one is whole.
          ((v_due.birthday + v_offer.expiry_days + 1)::timestamp at time zone v_due.timezone)
            - interval '1 second',
          private.offer_rules(v_offer)
        );
        exit;
      exception when unique_violation then
        if v_attempt >= 5 then
          raise;
        end if;
      end;
    end loop;
    v_given := v_given + 1;
  end loop;
  return v_given;
end;
$$;

create function public.give_birthday_gifts(p_limit integer default 200)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$ select private.give_birthday_gifts(now(), p_limit) $$;

comment on function public.give_birthday_gifts(integer) is
  'Service role only. Gives the birthday gifts of guests whose birthday is within a week, once a year at each restaurant, and says how many it gave: fewer than asked when none are left.';

-- ---------------------------------------------------------------------------------------------
-- Telling them: as before, with the birthday gift, and a switch that stops reminders alone
-- ---------------------------------------------------------------------------------------------

create or replace function private.reward_reminders(p_now timestamptz, p_limit integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_max_phones constant int := 10;
  -- How long before its end a guest hears about a reward, unless the restaurant set another number.
  c_days_before constant int := 7;
  -- For how long "it is ready" is still news.
  c_ready_for constant interval := interval '2 days';
  -- A birthday gift is given a week before the birthday, and is news until then.
  c_birthday_for constant interval := interval '7 days';
  -- The promise next to the consent for a restaurant's messages (consent.promo in the shared copy).
  c_restaurant_gap constant interval := interval '3 days';
  -- One a day from all restaurants together. A little less than a day: the job's time moves.
  c_guest_gap constant interval := interval '20 hours';
  v_reminders jsonb;
begin
  -- Two servers at once would both work out the same list: the second has nothing to do.
  if not pg_try_advisory_xact_lock(hashtextextended('reward_reminders', 0)) then
    return '[]'::jsonb;
  end if;

  with candidates as (
    select
      rw.id as reward_id,
      rw.guest_id,
      rw.restaurant_id,
      rw.expires_at,
      rw.points_spent,
      rw.starts_at,
      rw.title,
      rw.description as reward_description,
      r.name as restaurant_name,
      r.timezone,
      g.user_id,
      a.id as automation_id,
      -- A restaurant without a row has reminders on.
      coalesce(a.enabled, true) as reminds,
      o.kind as offer_kind,
      rw.issued_at,
      (rw.expires_at at time zone r.timezone)::date - (p_now at time zone r.timezone)::date
        as days_left,
      -- A reward of a few days is not about to end the moment it is given.
      least(
        case jsonb_typeof(a.config -> 'daysBefore')
          when 'number' then (a.config ->> 'daysBefore')::numeric::int
          else c_days_before
        end,
        floor(
          extract(epoch from rw.expires_at - greatest(rw.issued_at, rw.starts_at)) / 86400 / 2
        )::int
      ) as days_before
    from public.rewards rw
    join public.offers o on o.id = rw.offer_id
    join public.restaurants r on r.id = rw.restaurant_id and r.status = 'live'
    join public.guests g on g.id = rw.guest_id
    left join public.automations a
      on a.restaurant_id = rw.restaurant_id and a.kind = 'expiry_reminder'
    where rw.status = 'active'
      and rw.expires_at > p_now
      and (rw.starts_at is null or rw.starts_at <= p_now)
      and private.has_feature(rw.restaurant_id, 'automations')
      -- Not between 9 in the evening and 9 in the morning, where the restaurant is.
      and (p_now at time zone r.timezone)::time >= time '09:00'
      and (p_now at time zone r.timezone)::time < time '21:00'
      -- The latest answer to "may Abar send notifications" is yes.
      and coalesce((
        select c.granted
        from public.consents c
        where c.guest_id = rw.guest_id and c.restaurant_id is null and c.channel = 'push'
        order by c.created_at desc, c.seq desc
        limit 1
      ), false)
      and exists (
        select 1 from public.push_tokens t where t.user_id = g.user_id and t.disabled_at is null
      )
  ),
  due as (
    select c.*, case
      when c.reminds and c.days_left <= c.days_before then 'reward_expiring'
      -- Part of the gift, not a reminder: it goes out also where reminders are off.
      when c.offer_kind = 'birthday' and c.issued_at > p_now - c_birthday_for
        then 'reward_birthday'
      -- Only a reward that had to wait: the others could be used when they were given.
      when c.reminds and c.starts_at > p_now - c_ready_for then 'reward_ready'
    end as template_key
    from candidates c
  ),
  -- One for each guest: the reward that ends first.
  chosen as (
    select distinct on (d.guest_id) d.*
    from due d
    where d.template_key is not null
      -- Told already, or tried today. One that Expo did not take is tried again the next day.
      and not exists (
        select 1
        from public.messages m
        where m.dedupe_key = d.template_key || ':' || d.reward_id
          and not (m.status = 'failed' and m.scheduled_for <= p_now - c_guest_gap)
      )
      and not exists (
        select 1
        from public.messages m
        where m.guest_id = d.guest_id
          and m.status in ('sending', 'sent', 'delivered')
          and m.scheduled_for > p_now - case
            when m.restaurant_id = d.restaurant_id then c_restaurant_gap else c_guest_gap
          end
      )
    order by d.guest_id, d.expires_at, d.reward_id
  ),
  begun as (
    insert into public.messages (
      guest_id, restaurant_id, automation_id, channel_planned, channel_used, template_key, payload,
      status, scheduled_for, dedupe_key
    )
    select c.guest_id, c.restaurant_id,
      case when c.template_key <> 'reward_birthday' then c.automation_id end,
      'push_only', 'push', c.template_key,
      jsonb_build_object('reward_id', c.reward_id), 'sending', p_now,
      c.template_key || ':' || c.reward_id
    from chosen c
    order by c.expires_at, c.reward_id
    limit least(greatest(coalesce(p_limit, 0), 0), 100)
    on conflict (dedupe_key) do update
      set status = excluded.status, scheduled_for = excluded.scheduled_for
      where messages.status = 'failed'
    returning id, dedupe_key
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'kind', replace(c.template_key, 'reward_', ''),
      'reward_id', c.reward_id,
      'title', c.title,
      'reward_description', c.reward_description,
      'points_spent', c.points_spent,
      'restaurant_name', c.restaurant_name,
      'timezone', c.timezone,
      'expires_at', c.expires_at,
      'days_left', c.days_left,
      'phones', p.phones
    ) order by c.expires_at, c.reward_id
  ), '[]'::jsonb)
  into v_reminders
  from begun b
  join chosen c on b.dedupe_key = c.template_key || ':' || c.reward_id
  cross join lateral (
    select jsonb_agg(
      jsonb_build_object('id', t.id, 'token', t.expo_push_token)
      order by t.last_seen_at desc, t.id
    ) as phones
    from (
      select pt.id, pt.expo_push_token, pt.last_seen_at
      from public.push_tokens pt
      where pt.user_id = c.user_id and pt.disabled_at is null
      order by pt.last_seen_at desc, pt.id
      limit c_max_phones
    ) t
  ) p;
  return v_reminders;
end;
$$;

create or replace function public.finish_reward_reminders(p_sent uuid[], p_failed uuid[] default '{}')
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.messages m
  set
    status = (case when m.id = any (p_sent) then 'sent' else 'failed' end)::public.message_status,
    sent_at = case when m.id = any (p_sent) then now() end
  where (m.id = any (p_sent) or m.id = any (p_failed))
    and m.status = 'sending'
    and m.template_key in ('reward_ready', 'reward_expiring', 'reward_birthday')
$$;

comment on function public.begin_reward_reminders(integer) is
  'Service role only. The next reminders to send about rewards that are ready or about to end, and about birthday gifts, each with the phones to tell; an empty list when there are none (left). Each is answered once, so a guest is never told twice; one that finish_reward_reminders() called failed comes back a day later.';

-- ---------------------------------------------------------------------------------------------
-- The owner's side (RestaurantAutomations in packages/shared)
-- ---------------------------------------------------------------------------------------------

create function private.automations_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'birthday_gift', (
      select jsonb_build_object(
        'id', o.id,
        'title', o.title,
        'description', o.reward_description,
        'min_spend_cents', o.min_spend_cents,
        'dine_in_only', o.dine_in_only,
        'expiry_days', o.expiry_days
      )
      from public.offers o
      where o.restaurant_id = p_restaurant_id and o.kind = 'birthday' and o.active
    ),
    -- On until the restaurant switches them off: they only speak of what a guest already has.
    'reminders', coalesce((
      select a.enabled
      from public.automations a
      where a.restaurant_id = p_restaurant_id and a.kind = 'expiry_reminder'
    ), true)
  )
$$;

create function public.get_automations(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  return private.automations_json(p_restaurant_id);
end;
$$;

-- p_gift null stops it. Who already has one keeps it as it was.
create function public.save_birthday_gift(p_restaurant_id uuid, p_gift jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_description text := btrim(regexp_replace(coalesce(p_gift ->> 'description', ''), '\s+', ' ', 'g'));
  v_title text := btrim(regexp_replace(coalesce(p_gift ->> 'title', ''), '\s+', ' ', 'g'));
  v_min_spend integer := (p_gift ->> 'min_spend_cents')::integer;
  v_dine_in_only boolean := coalesce((p_gift ->> 'dine_in_only')::boolean, false);
  v_expiry_days integer := (p_gift ->> 'expiry_days')::integer;
begin
  perform private.require_member(p_restaurant_id);
  perform pg_advisory_xact_lock(hashtextextended('birthday_gift:' || p_restaurant_id, 0));
  if p_gift is null or jsonb_typeof(p_gift) = 'null' then
    update public.offers o
    set active = false
    where o.restaurant_id = p_restaurant_id and o.kind = 'birthday' and o.active;
    return private.automations_json(p_restaurant_id);
  end if;
  if length(v_description) not between 1 and 120 or v_description ~ '[[:cntrl:]]'
    or length(v_title) not between 1 and 80 or v_title ~ '[[:cntrl:]]'
    or v_expiry_days is null or v_expiry_days not between 1 and 365
    or v_min_spend not between 1 and 500000
  then
    raise exception 'The gift has a title, up to 120 characters, 1 to 365 days and a spend up to $5,000'
      using errcode = '22023';
  end if;

  -- The one there is, or was: started again, it is the same offer.
  update public.offers o
  set active = true, title = v_title, reward_description = v_description,
    min_spend_cents = v_min_spend, dine_in_only = v_dine_in_only, expiry_days = v_expiry_days
  where o.id = (
    select l.id from public.offers l
    where l.restaurant_id = p_restaurant_id and l.kind = 'birthday'
    order by l.active desc, l.updated_at desc, l.id
    limit 1
  );
  if not found then
    insert into public.offers (
      restaurant_id, kind, title, reward_description, min_spend_cents, dine_in_only, expiry_days
    ) values (
      p_restaurant_id, 'birthday', v_title, v_description, v_min_spend, v_dine_in_only, v_expiry_days
    );
  end if;
  return private.automations_json(p_restaurant_id);
end;
$$;

create function public.set_reminders(p_restaurant_id uuid, p_enabled boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  if p_enabled is null then
    raise exception 'p_enabled is required' using errcode = '22023';
  end if;
  insert into public.automations (restaurant_id, kind, enabled)
  values (p_restaurant_id, 'expiry_reminder', p_enabled)
  on conflict (restaurant_id, kind) do update set enabled = excluded.enabled;
  return private.automations_json(p_restaurant_id);
end;
$$;

comment on function public.get_automations(uuid) is
  'What a restaurant does for its guests by itself: the birthday gift (null: none) and whether reminders are on. Owners and managers only.';
comment on function public.save_birthday_gift(uuid, jsonb) is
  'Sets the gift guests get for their birthday, or with null stops it. Answers with get_automations(). Owners and managers only.';
comment on function public.set_reminders(uuid, boolean) is
  'Switches a restaurant''s reminders of rewards on or off. Answers with get_automations(). Owners and managers only.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.next_birthday(integer, integer, date)
  from public, anon, authenticated, service_role;
revoke all on function private.offer_rules(public.offers)
  from public, anon, authenticated, service_role;
revoke all on function private.give_birthday_gifts(timestamptz, integer)
  from public, anon, authenticated, service_role;
revoke all on function private.automations_json(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.give_birthday_gifts(integer)
  from public, anon, authenticated, service_role;
revoke all on function public.get_automations(uuid) from public, anon, authenticated, service_role;
revoke all on function public.save_birthday_gift(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.set_reminders(uuid, boolean)
  from public, anon, authenticated, service_role;

grant execute on function public.give_birthday_gifts(integer) to service_role;
grant execute on function public.get_automations(uuid) to authenticated;
grant execute on function public.save_birthday_gift(uuid, jsonb) to authenticated;
grant execute on function public.set_reminders(uuid, boolean) to authenticated;
