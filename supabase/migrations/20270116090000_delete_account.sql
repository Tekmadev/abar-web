-- Deleting an account (docs/DATA_MODEL.md, "Deleting an account").
--
-- The app must offer it (App Store Review Guidelines, 5.1.1(v)), and Google Play also asks for a
-- page on the web. Both call `delete_my_account`. It erases the person: their profile, sign-in,
-- points, rewards, consents, messages, menu chats and whatever they typed. A restaurant keeps the
-- order, the bill and the stars, without anybody's name on them. Nothing is kept aside: it cannot
-- be undone.

-- ---------------------------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------------------------

-- When this session last proved who it is: a texted code, Google or a password. Supabase Auth
-- writes it in the token (`amr`), and it stays the same when the token is refreshed.
create function private.signed_in_at()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select to_timestamp(max((m ->> 'timestamp')::bigint))
  from jsonb_array_elements(
    case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
      then (select auth.jwt()) -> 'amr' else '[]'::jsonb end
  ) m
  where m ->> 'method' in ('otp', 'oauth', 'password')
    and (m ->> 'timestamp') ~ '^[0-9]{1,12}$'
$$;

-- How long after signing in an account can be deleted without signing in once more. The website
-- keeps its session for the page as long (apps/web/lib/account).
create function private.account_deletion_time()
returns interval
language sql
immutable parallel safe
set search_path = ''
as $$ select interval '10 minutes' $$;

-- The account's sign-in, and those it took over (`redeem_merge_ticket`): the same person on the
-- same phone, before they signed in with their number. An anonymous one stays behind empty, and so
-- does a Google one that could not be linked. A tablet's own sign-in is never one of them.
create function private.account_user_ids(p_user_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_agg(a.id order by a.id)
  from (
    select p_user_id as id
    union
    select u.id
    from public.merge_tickets t
    join auth.users u on u.id = t.from_user_id
    where t.redeemed_by = p_user_id
      and (u.is_anonymous or private.is_google_only(u.id))
      and not exists (select 1 from public.devices d where d.auth_user_id = u.id)
  ) a
$$;

-- Why an account cannot go right now, or null. Each one is something its owner can end.
create function private.account_deletion_blocked(p_user_ids uuid[], p_guest_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from private.team_members m
      where m.user_id = any (p_user_ids) and m.removed_at is null
    ) then 'team'
    -- A restaurant would be left without the person who runs it.
    when exists (
      select 1 from public.restaurant_members m where m.user_id = any (p_user_ids)
    ) then 'restaurant'
    -- The kitchen still has an order of theirs. One that staff never closed counts for a day, as
    -- on their screen.
    when exists (
      select 1 from public.orders o
      where (o.user_id = any (p_user_ids) or o.guest_id = p_guest_id)
        and o.status in ('new', 'accepted', 'preparing', 'ready')
        and o.created_at > now() - interval '1 day'
    ) then 'order_open'
    -- They sit in a group, or had something on a bill the table has not settled.
    when exists (
      select 1
      from private.group_members m
      join private.group_orders g on g.id = m.group_id
      where m.guest_id = p_guest_id
        and (
          (m.status in ('in', 'asking') and private.group_status(g) <> 'closed')
          or (
            private.group_on_board(g)
            and exists (select 1 from private.group_round_members rm where rm.member_id = m.id)
          )
        )
    ) then 'group_open'
  end
$$;

-- ---------------------------------------------------------------------------------------------
-- What there is to lose
-- ---------------------------------------------------------------------------------------------

create function public.get_account_deletion()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_guest_id uuid;
begin
  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  return jsonb_build_object(
    -- False for a number that signed in and never became an account.
    'has_account', v_guest_id is not null,
    'blocked', private.account_deletion_blocked(private.account_user_ids(v_user_id), v_guest_id),
    'rewards', (
      select count(*) from public.rewards w
      where w.guest_id = v_guest_id and w.status = 'active' and w.expires_at > now()
    ),
    'restaurants_with_points', (
      select count(*) from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.points_balance > 0
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Deleting
-- ---------------------------------------------------------------------------------------------

-- As in 20261216070000_place_order, except while an account is being deleted: nothing about its
-- old orders changes for the screens and phones that watch them.
create or replace function private.broadcast_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  if coalesce(current_setting('abar.deleting_account', true), '') = 'on' then
    return null;
  end if;
  v_payload := private.order_broadcast(new, tg_op);
  perform realtime.send(v_payload, tg_op, 'order:' || new.id, true);
  perform realtime.send(v_payload, tg_op, 'orders:' || new.restaurant_id, true);
  return null;
end;
$$;

-- Erases one account, or says why it cannot go now. Its owner calls it through
-- `delete_my_account()`; the team calls it by hand for somebody who lost their number and wrote to
-- us (docs/RUNBOOK.md, "Deleting an account").
create function private.erase_account(p_user_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_guest_id uuid;
  v_user_ids uuid[];
  v_order_ids uuid[];
  v_blocked text;
begin
  -- One deletion at a time, and no sign-in changes the account meanwhile.
  perform 1 from auth.users u where u.id = p_user_id for no key update;
  if not found then
    raise exception 'No such account' using errcode = 'P0002';
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = p_user_id;
  v_user_ids := private.account_user_ids(p_user_id);

  -- The same locks in the same order as whatever gives points, gifts and rewards (DATA_MODEL,
  -- "What a first order gives"), so staff at a tablet at this moment and this call wait for each
  -- other: the guest's group and purchases, their bills, the orders, the rewards, the guest.
  if v_guest_id is not null then
    perform private.lock_group_guest(v_guest_id);
    perform pg_advisory_xact_lock(hashtextextended('points_reward:' || v_guest_id, 0));
    perform pg_advisory_xact_lock(hashtextextended('bill:' || x.restaurant_id || v_guest_id, 0))
    from (
      select gr.restaurant_id from public.guest_restaurants gr
      where gr.guest_id = v_guest_id
      order by gr.restaurant_id
    ) x;
  end if;
  select array_agg(x.id) into v_order_ids
  from (
    select o.id from public.orders o
    where o.user_id = any (v_user_ids) or o.guest_id = v_guest_id
    order by o.id
    for update
  ) x;
  perform 1 from public.rewards w where w.guest_id = v_guest_id order by w.id for update;
  perform 1 from public.guest_restaurants gr
  where gr.guest_id = v_guest_id
  order by gr.restaurant_id
  for update;
  perform 1 from public.guests g where g.id = v_guest_id for update;

  v_blocked := private.account_deletion_blocked(v_user_ids, v_guest_id);
  if v_blocked is not null then
    return v_blocked;
  end if;

  perform set_config('abar.allow_append_only_change', 'on', true);
  perform set_config('abar.deleting_account', 'on', true);

  -- What they typed. An order's note can say something about somebody's health.
  delete from public.chat_sessions c
  where c.user_id = any (v_user_ids) or c.guest_id = v_guest_id;
  update public.order_items i
  set notes = null
  where i.notes is not null
    and (
      (i.order_id = any (v_order_ids) and i.group_member_id is null)
      or i.group_member_id in (
        select m.id from private.group_members m where m.guest_id = v_guest_id
      )
    );
  delete from private.group_lines l
  using private.group_members m
  where m.guest_id = v_guest_id
    and l.group_id = m.group_id and l.member_id = m.id and l.order_id is null;
  update public.ratings r
  set comment = null, private_feedback = null
  where r.guest_id = v_guest_id;

  -- Their orders stay with the restaurant, as nobody's.
  update public.orders o
  set notes = null, user_id = null, guest_id = null
  where o.id = any (v_order_ids);
  update public.order_events e
  set actor_user_id = null
  where e.order_id = any (v_order_ids) and e.actor_user_id = any (v_user_ids);

  -- Points before the rewards they paid for. Everything else that is the guest's goes with the
  -- guest: consents, messages, visits, accepted terms, the account's code. Bills, ratings and
  -- groups stay, and lose the guest (the foreign keys say which).
  delete from public.points_ledger l where l.guest_id = v_guest_id;
  delete from public.rewards w where w.guest_id = v_guest_id;
  delete from public.guests g where g.id = v_guest_id;

  -- The sign-in, with its sessions, its Google and its phones. Supabase Auth ties neither its log
  -- nor a sign-in half done to the account, so they do not go by themselves.
  delete from auth.flow_state f where f.user_id = any (v_user_ids);
  delete from auth.audit_log_entries a
  where a.payload ->> 'actor_id' = any (v_user_ids::text[]);
  delete from auth.users u where u.id = any (v_user_ids);

  perform set_config('abar.allow_append_only_change', '', true);
  perform set_config('abar.deleting_account', '', true);
  return null;
end;
$$;

create function public.delete_my_account()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_anonymous boolean;
  v_blocked text;
begin
  if exists (select 1 from public.devices d where d.auth_user_id = v_user_id) then
    raise exception 'An Orders screen is not an account'
      using errcode = '42501', hint = 'Sign the screen out in the restaurant''s settings.';
  end if;

  select u.is_anonymous into v_anonymous
  from auth.users u
  where u.id = v_user_id
  for no key update;
  if not found then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- An unlocked phone in someone else's hand is not enough. Whoever never signed in has nothing to
  -- prove it with, and nothing here but this session's own orders and chats.
  if not v_anonymous
    and coalesce(private.signed_in_at(), '-infinity') <= now() - private.account_deletion_time()
  then
    return jsonb_build_object('ok', false, 'error', 'sign_in_again');
  end if;

  v_blocked := private.erase_account(v_user_id);
  if v_blocked is not null then
    return jsonb_build_object('ok', false, 'error', v_blocked);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function private.erase_account(uuid) is
  'Erases an account for good, whoever asks; null when done, or what stands in the way (private.account_deletion_blocked). Clients cannot call it.';
comment on function public.get_account_deletion() is
  'Before deleting the caller''s account: whether there is one, why it cannot go now (blocked: team, restaurant, order_open, group_open or null), the rewards waiting and at how many restaurants there are points.';
comment on function public.delete_my_account() is
  'Erases the caller for good: profile, sign-in, points, rewards, consents, messages, chats and notes. Restaurants keep orders, bills and stars without the person. Refuses (error) with sign_in_again unless they signed in within ten minutes, or with what get_account_deletion() calls blocked.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.signed_in_at()
  from public, anon, authenticated, service_role;
revoke all on function private.account_deletion_time()
  from public, anon, authenticated, service_role;
revoke all on function private.account_user_ids(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.account_deletion_blocked(uuid[], uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.erase_account(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_account_deletion()
  from public, anon, authenticated, service_role;
revoke all on function public.delete_my_account()
  from public, anon, authenticated, service_role;

grant execute on function public.get_account_deletion() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
