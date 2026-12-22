-- W8b: reminders about the rewards a guest has, on phones with the app (docs/DATA_MODEL.md,
-- "Reminders").
--
-- Once a day the web server asks whom to remind and sends the notifications (apps/web/lib/push). The
-- database decides everything: that the guest agreed, that it is not night at the restaurant, that
-- nobody is told twice, or too often.

-- What to remind of at p_now. Its own function so that tests can choose the moment.
create function private.reward_reminders(p_now timestamptz, p_limit integer)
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
    join public.restaurants r on r.id = rw.restaurant_id and r.status = 'live'
    join public.guests g on g.id = rw.guest_id
    -- A restaurant without a row has reminders on.
    left join public.automations a
      on a.restaurant_id = rw.restaurant_id and a.kind = 'expiry_reminder'
    where rw.status = 'active'
      and rw.expires_at > p_now
      and (rw.starts_at is null or rw.starts_at <= p_now)
      and coalesce(a.enabled, true)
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
      when c.days_left <= c.days_before then 'reward_expiring'
      -- Only a reward that had to wait: the others could be used when they were given.
      when c.starts_at > p_now - c_ready_for then 'reward_ready'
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
    select c.guest_id, c.restaurant_id, c.automation_id, 'push_only', 'push', c.template_key,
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
      'kind', case c.template_key when 'reward_ready' then 'ready' else 'expiring' end,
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

create function public.begin_reward_reminders(p_limit integer default 50)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$ select private.reward_reminders(now(), p_limit) $$;

comment on function public.begin_reward_reminders(integer) is
  'Service role only. The next reminders to send about rewards that are ready or about to end, each with the phones to tell; an empty list when there are none (left). Each is answered once, so a guest is never told twice; one that finish_reward_reminders() called failed comes back a day later.';

create function public.finish_reward_reminders(p_sent uuid[], p_failed uuid[] default '{}')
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
    and m.template_key in ('reward_ready', 'reward_expiring')
$$;

comment on function public.finish_reward_reminders(uuid[], uuid[]) is
  'Service role only. Says which reminders Expo took for at least one phone, and which for none.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.reward_reminders(timestamptz, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.begin_reward_reminders(integer)
  from public, anon, authenticated, service_role;
revoke all on function public.finish_reward_reminders(uuid[], uuid[])
  from public, anon, authenticated, service_role;

grant execute on function public.begin_reward_reminders(integer) to service_role;
grant execute on function public.finish_reward_reminders(uuid[], uuid[]) to service_role;
