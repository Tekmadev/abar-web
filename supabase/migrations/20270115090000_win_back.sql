-- W8d: a gift for guests who stopped coming, told by a notification from the app
-- (docs/DATA_MODEL.md, "Win-back gifts").
--
-- An owner sets the gift on the Rewards page, and after how many days without a visit a guest gets
-- it. "We miss you" with a gift is a restaurant's advertising. So it goes only to guests who said
-- yes to that restaurant's offers by notification, in the app, and it follows the limits that hold
-- for every message. While a restaurant has no active win-back offer, nobody gets one.

-- ---------------------------------------------------------------------------------------------
-- The yes it needs
-- ---------------------------------------------------------------------------------------------

-- Abar's own push statement (push-2026-12) speaks of rewards, and the offers box of texts and
-- emails. These two speak of a restaurant's offers by notification: the switch on the app's account
-- screen, and the app's own offers box, one text with a version for each channel it covers. Word for
-- word as in packages/shared/src/copy/en.ts.
insert into public.consent_wordings (version, channel, locale, body, body_sha256) values
  (
    'offers-push-2026-12',
    'push',
    'en',
    '{restaurant} may send me offers and news by notification through Abar, no more than one message every 3 days. I can turn them off at any time in my profile or in my phone''s settings.',
    '1c149bec4fa1f29b9b2501bd3ee89294ee7c6a4fb1943a4c22aca617ddb49390'
  ),
  (
    'promo-app-push-2026-12',
    'push',
    'en',
    '{restaurant} may send me offers and news by notification, text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can turn them off in my profile, reply STOP or unsubscribe at any time.',
    'a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee'
  ),
  (
    'promo-app-sms-2026-12',
    'sms',
    'en',
    '{restaurant} may send me offers and news by notification, text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can turn them off in my profile, reply STOP or unsubscribe at any time.',
    'a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee'
  ),
  (
    'promo-app-email-2026-12',
    'email',
    'en',
    '{restaurant} may send me offers and news by notification, text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can turn them off in my profile, reply STOP or unsubscribe at any time.',
    'a70c9f149b0684a3be96fe016c57d6b22abecd33717399786291e6875e19c4ee'
  );

-- As in 20270106090000_first_order_gift, with a box in the app that covers notifications too.
create or replace function public.claim_order_perks(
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
      -- Only a statement that names the restaurant is about its offers. A yes to offers by
      -- notification is given in the app alone: Apple asks for the statement to be shown there
      -- (App Review Guidelines, 4.5.4).
      or exists (
        select 1
        from unnest(v_wordings) w
        where strpos(w.body, '{restaurant}') = 0
          or (w.channel = 'push' and p_source <> 'app_claim')
      )
    then
      raise exception 'The offers box takes one known wording per channel, and push only in the app'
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
  'Makes an order placed before signing up the caller''s, within 12 hours, and gives what it earns: the welcome gift once the kitchen accepts it, the points once it is served, less what a bill typed on the same visit gave already. The same order again answers the same and gives nothing more. p_promo_wording_versions: the wordings of the ticked offers box, one per channel (sms, email, and push from the app); null or empty when unticked. p_qr_code: the code scanned on the way there. Needs a finished sign-up. Sources: web_claim, app_claim.';

-- ---------------------------------------------------------------------------------------------
-- The rules for every message, in one place
-- ---------------------------------------------------------------------------------------------

-- Not between 9 in the evening and 9 in the morning, where the restaurant is.
create function private.in_message_hours(p_now timestamptz, p_timezone text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (p_now at time zone p_timezone)::time >= time '09:00'
    and (p_now at time zone p_timezone)::time < time '21:00'
$$;

-- The guest's latest answer to "may Abar send notifications" is yes, and a phone has the app.
create function private.takes_notifications(p_guest_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select c.granted
    from public.consents c
    where c.guest_id = p_guest_id and c.restaurant_id is null and c.channel = 'push'
    order by c.created_at desc, c.seq desc
    limit 1
  ), false) and exists (
    select 1
    from public.guests g
    join public.push_tokens t on t.user_id = g.user_id and t.disabled_at is null
    where g.id = p_guest_id
  )
$$;

-- The guest's latest answer about this restaurant's own offers on a channel is yes. A yes to a
-- statement that does not name the restaurant is about something else.
create function private.agreed_to_offers(
  p_guest_id uuid,
  p_restaurant_id uuid,
  p_channel public.consent_channel
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select c.granted and strpos(w.body, '{restaurant}') > 0
    from public.consents c
    left join public.consent_wordings w on w.version = c.wording_version
    where c.guest_id = p_guest_id and c.restaurant_id = p_restaurant_id and c.channel = p_channel
    order by c.created_at desc, c.seq desc
    limit 1
  ), false)
$$;

-- One message in three days from a restaurant, as its statements promise (consent.promo in the
-- shared copy), and one a day from all restaurants together. A little less than a day: the job's
-- time moves.
create function private.heard_lately(p_guest_id uuid, p_restaurant_id uuid, p_now timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages m
    where m.guest_id = p_guest_id
      and m.status in ('sending', 'sent', 'delivered')
      and m.scheduled_for > p_now - case
        when m.restaurant_id = p_restaurant_id then interval '3 days' else interval '20 hours'
      end
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Giving it
-- ---------------------------------------------------------------------------------------------

-- One at a time: the one guests get now.
create unique index offers_one_active_winback
  on public.offers (restaurant_id) where active and kind = 'winback';

-- After how many days without a visit (AutomationConfigs.winback in packages/shared).
create function private.winback_days(p_config jsonb)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case jsonb_typeof(p_config -> 'daysSinceVisit')
    when 'number' then (p_config ->> 'daysSinceVisit')::numeric::int
    else 30
  end
$$;

-- Gives the gifts that are due at p_now and says how many. Its own function so that tests can
-- choose the moment. Only guests who can hear of it at that moment get one: a gift nobody knows of
-- brings nobody back.
create function private.give_winback_gifts(p_now timestamptz, p_limit integer)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- A guest who comes back gets the next one half a year later at the earliest, so that staying
  -- away for a while never becomes the way to eat for free.
  c_once_in constant interval := interval '180 days';
  -- One such gift a day from all restaurants together, as a guest hears of one thing a day.
  c_guest_gap constant interval := interval '20 hours';
  v_offer public.offers;
  v_due record;
  v_given int := 0;
  v_attempt int;
begin
  -- Two servers at once would both work out the same guests: the second has nothing to do.
  if not pg_try_advisory_xact_lock(hashtextextended('winback_gifts', 0)) then
    return 0;
  end if;

  for v_due in
    -- Of several restaurants, the one they were at last.
    select distinct on (gr.guest_id) o.id as offer_id, gr.guest_id, r.timezone, t.today
    from public.offers o
    join public.automations a
      on a.restaurant_id = o.restaurant_id and a.kind = 'winback' and a.enabled
    join public.restaurants r on r.id = o.restaurant_id and r.status = 'live'
    -- They have been there: an order the kitchen took, or a bill.
    join public.guest_restaurants gr on gr.restaurant_id = r.id and gr.visit_count > 0
    cross join lateral (select (p_now at time zone r.timezone)::date as today) t
    where o.kind = 'winback'
      and o.active
      and private.has_feature(r.id, 'automations')
      and t.today - (gr.last_visit_at at time zone r.timezone)::date
        >= private.winback_days(a.config)
      -- Once for each time they stay away, and not again soon.
      and not exists (
        select 1
        from public.rewards w
        join public.offers k on k.id = w.offer_id and k.kind = 'winback'
        where w.guest_id = gr.guest_id
          and (
            (w.restaurant_id = r.id and w.issued_at > least(gr.last_visit_at, p_now - c_once_in))
            or w.issued_at > p_now - c_guest_gap
          )
      )
      -- Something there waits for them already.
      and not exists (
        select 1
        from public.rewards w
        where w.guest_id = gr.guest_id
          and w.restaurant_id = r.id
          and w.status = 'active'
          and w.expires_at > p_now
      )
      -- They sit there now, and the kitchen has yet to take their order.
      and not exists (
        select 1
        from public.orders w
        where w.guest_id = gr.guest_id
          and w.restaurant_id = r.id
          and w.status = 'new'
          and w.created_at > p_now - interval '12 hours'
      )
      and private.in_message_hours(p_now, r.timezone)
      and private.takes_notifications(gr.guest_id)
      and private.agreed_to_offers(gr.guest_id, r.id, 'push')
      and not private.heard_lately(gr.guest_id, r.id, p_now)
    order by gr.guest_id, gr.last_visit_at desc, r.id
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
          -- Its days count from tomorrow, and the last one is whole.
          ((v_due.today + v_offer.expiry_days + 1)::timestamp at time zone v_due.timezone)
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

create function public.give_winback_gifts(p_limit integer default 200)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$ select private.give_winback_gifts(now(), p_limit) $$;

comment on function public.give_winback_gifts(integer) is
  'Service role only. Gives the win-back gifts that are due: to guests who have not been at a restaurant for as many days as it chose, said yes to its offers by notification, and can be told now. Says how many it gave: fewer than asked when none are left.';

-- ---------------------------------------------------------------------------------------------
-- Telling them: as in 20270110090000_birthday_gift, with this gift, and the rules from above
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
  -- A gift for coming back is news for as long, when others came first.
  c_winback_for constant interval := interval '7 days';
  -- One that failed is tried again a day later. A little less: the job's time moves.
  c_again_after constant interval := interval '20 hours';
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
      b.id as winback_id,
      -- A restaurant without a row has reminders on.
      coalesce(a.enabled, true) as reminds,
      o.kind as offer_kind,
      rw.issued_at,
      gr.last_visit_at,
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
    left join public.automations b
      on b.restaurant_id = rw.restaurant_id and b.kind = 'winback'
    left join public.guest_restaurants gr
      on gr.guest_id = rw.guest_id and gr.restaurant_id = rw.restaurant_id
    where rw.status = 'active'
      and rw.expires_at > p_now
      and (rw.starts_at is null or rw.starts_at <= p_now)
      and private.has_feature(rw.restaurant_id, 'automations')
      and private.in_message_hours(p_now, r.timezone)
      and private.takes_notifications(rw.guest_id)
  ),
  due as (
    select c.*, case
      when c.reminds and c.days_left <= c.days_before then 'reward_expiring'
      -- Part of the gift, not a reminder: it goes out also where reminders are off.
      when c.offer_kind = 'birthday' and c.issued_at > p_now - c_birthday_for
        then 'reward_birthday'
      -- A restaurant's advertising: only with a yes to its offers, and not once they came back.
      when c.offer_kind = 'winback'
        then case
          when c.issued_at > p_now - c_winback_for
            and c.last_visit_at < c.issued_at
            and private.agreed_to_offers(c.guest_id, c.restaurant_id, 'push')
          then 'reward_winback'
        end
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
          and not (m.status = 'failed' and m.scheduled_for <= p_now - c_again_after)
      )
      and not private.heard_lately(d.guest_id, d.restaurant_id, p_now)
    order by d.guest_id, d.expires_at, d.reward_id
  ),
  begun as (
    insert into public.messages (
      guest_id, restaurant_id, automation_id, channel_planned, channel_used, template_key, payload,
      status, scheduled_for, dedupe_key
    )
    select c.guest_id, c.restaurant_id,
      case c.template_key
        when 'reward_birthday' then null
        when 'reward_winback' then c.winback_id
        else c.automation_id
      end,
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
    and m.template_key in ('reward_ready', 'reward_expiring', 'reward_birthday', 'reward_winback')
$$;

comment on function public.begin_reward_reminders(integer) is
  'Service role only. The next reminders to send about rewards that are ready or about to end, and about birthday and win-back gifts, each with the phones to tell; an empty list when there are none (left). Each is answered once, so a guest is never told twice; one that finish_reward_reminders() called failed comes back a day later.';

-- ---------------------------------------------------------------------------------------------
-- The owner's side (RestaurantAutomations in packages/shared)
-- ---------------------------------------------------------------------------------------------

-- WelcomeGift in packages/shared.
create function private.gift_json(p_offer public.offers)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_offer.id,
    'title', p_offer.title,
    'description', p_offer.reward_description,
    'min_spend_cents', p_offer.min_spend_cents,
    'dine_in_only', p_offer.dine_in_only,
    'expiry_days', p_offer.expiry_days
  )
$$;

create or replace function private.automations_json(p_restaurant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'birthday_gift', (
      select private.gift_json(o)
      from public.offers o
      where o.restaurant_id = p_restaurant_id and o.kind = 'birthday' and o.active
    ),
    'winback_gift', (
      select private.gift_json(o)
        || jsonb_build_object('days_since_visit', private.winback_days(a.config))
      from public.offers o
      join public.automations a
        on a.restaurant_id = o.restaurant_id and a.kind = 'winback' and a.enabled
      where o.restaurant_id = p_restaurant_id and o.kind = 'winback' and o.active
    ),
    -- On until the restaurant switches them off: they only speak of what a guest already has.
    'reminders', coalesce((
      select a.enabled
      from public.automations a
      where a.restaurant_id = p_restaurant_id and a.kind = 'expiry_reminder'
    ), true)
  )
$$;

-- Sets the one gift of a kind that a restaurant gives by itself; null stops it. Who already has one
-- keeps it as it was. The caller has checked who asks.
create function private.save_gift(p_restaurant_id uuid, p_kind public.offer_kind, p_gift jsonb)
returns void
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
  perform pg_advisory_xact_lock(hashtextextended(p_kind || '_gift:' || p_restaurant_id, 0));
  if p_gift is null or jsonb_typeof(p_gift) = 'null' then
    update public.offers o
    set active = false
    where o.restaurant_id = p_restaurant_id and o.kind = p_kind and o.active;
    return;
  end if;
  if length(v_description) not between 1 and 120 or v_description ~ '[[:cntrl:]]'
    or length(v_title) not between 1 and 80 or v_title ~ '[[:cntrl:]]'
    or v_expiry_days is null or v_expiry_days not between 1 and 365
    or v_min_spend not between 1 and 500000
  then
    raise exception 'The gift has a title, up to 120 characters, 1 to 365 days and a spend up to $5,000'
      using errcode = '22023';
  end if;

  -- The one there is, or was: started again, it is the same offer, under the rules asked for now.
  update public.offers o
  set active = true, title = v_title, reward_description = v_description,
    min_spend_cents = v_min_spend, dine_in_only = v_dine_in_only, expiry_days = v_expiry_days,
    valid_days = null, valid_start_time = null, valid_end_time = null
  where o.id = (
    select l.id from public.offers l
    where l.restaurant_id = p_restaurant_id and l.kind = p_kind
    order by l.active desc, l.updated_at desc, l.id
    limit 1
  );
  if not found then
    insert into public.offers (
      restaurant_id, kind, title, reward_description, min_spend_cents, dine_in_only, expiry_days
    ) values (
      p_restaurant_id, p_kind, v_title, v_description, v_min_spend, v_dine_in_only, v_expiry_days
    );
  end if;
end;
$$;

create or replace function public.save_birthday_gift(p_restaurant_id uuid, p_gift jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_restaurant_id);
  perform private.save_gift(p_restaurant_id, 'birthday', p_gift);
  return private.automations_json(p_restaurant_id);
end;
$$;

create function public.save_winback_gift(p_restaurant_id uuid, p_gift jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_days integer := (p_gift ->> 'days_since_visit')::integer;
begin
  perform private.require_member(p_restaurant_id);
  perform private.save_gift(p_restaurant_id, 'winback', p_gift);
  if p_gift is null or jsonb_typeof(p_gift) = 'null' then
    update public.automations a
    set enabled = false
    where a.restaurant_id = p_restaurant_id and a.kind = 'winback';
    return private.automations_json(p_restaurant_id);
  end if;
  if v_days is null or v_days not between 7 and 365 then
    raise exception 'A guest gets it after 7 to 365 days without a visit' using errcode = '22023';
  end if;
  insert into public.automations (restaurant_id, kind, enabled, config)
  values (p_restaurant_id, 'winback', true, jsonb_build_object('daysSinceVisit', v_days))
  on conflict (restaurant_id, kind) do update
    set enabled = excluded.enabled, config = excluded.config;
  return private.automations_json(p_restaurant_id);
end;
$$;

comment on function public.get_automations(uuid) is
  'What a restaurant does for its guests by itself: the birthday gift and the win-back gift (null: none) and whether reminders are on. Owners and managers only.';
comment on function public.save_winback_gift(uuid, jsonb) is
  'Sets the gift for guests who stopped coming, with days_since_visit (7 to 365), or with null stops it. Answers with get_automations(). Owners and managers only.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.in_message_hours(timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function private.takes_notifications(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.agreed_to_offers(uuid, uuid, public.consent_channel)
  from public, anon, authenticated, service_role;
revoke all on function private.heard_lately(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function private.winback_days(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.give_winback_gifts(timestamptz, integer)
  from public, anon, authenticated, service_role;
revoke all on function private.gift_json(public.offers)
  from public, anon, authenticated, service_role;
revoke all on function private.save_gift(uuid, public.offer_kind, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.give_winback_gifts(integer)
  from public, anon, authenticated, service_role;
revoke all on function public.save_winback_gift(uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.give_winback_gifts(integer) to service_role;
grant execute on function public.save_winback_gift(uuid, jsonb) to authenticated;
