-- Recently opened restaurants (Shajeed, 2026-12-16): the app's Scan tab lists the last few
-- restaurants a diner opened, so going back to one is a tap. See docs/DATA_MODEL.md, "Recently
-- opened restaurants".
--
-- Opening a restaurant is not joining it: nothing here creates a guest profile, a
-- guest_restaurants row, a visit or a consent, and the restaurant never sees who opened it.
--
-- * recent_restaurants: one row per account and restaurant, with when the account last opened
--   it. Any account, anonymous sessions too. Diners read and remove their own rows; only the
--   functions below write.
-- * record_restaurant_open(slug): the caller opened a live or paused restaurant (the app on
--   opening its page, the web menu page for a signed-in browser). Unknown slugs and restaurants
--   diners cannot see are ignored. Keeps the newest 10 per account.
-- * get_my_recent_restaurants(limit): the caller's, newest first, live and paused only, in the
--   shape of get_my_restaurants (MyRecentRestaurant in the shared package).
-- * redeem_merge_ticket(token): also moves them, so a scan before signing in still counts.

-- ---------------------------------------------------------------------------------------------
-- recent_restaurants
-- ---------------------------------------------------------------------------------------------

create table public.recent_restaurants (
  user_id uuid not null references auth.users (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  last_opened_at timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);

comment on table public.recent_restaurants is
  'The restaurants each account opened lately, the newest 10 per account (any account, anonymous sessions too). Opening is not joining: no guest profile, visit or consent. Written only by record_restaurant_open() and redeem_merge_ticket(); diners read and remove their own rows.';
comment on column public.recent_restaurants.last_opened_at is
  'When the account last opened the restaurant''s page or menu.';

-- The Scan tab's list, newest first, and the cascade when a restaurant is deleted.
create index recent_restaurants_user_opened_idx
  on public.recent_restaurants (user_id, last_opened_at desc);
create index recent_restaurants_restaurant_idx on public.recent_restaurants (restaurant_id);

alter table public.recent_restaurants enable row level security;

grant select, delete on public.recent_restaurants to authenticated;

create policy "diners read their own recent restaurants"
  on public.recent_restaurants for select to authenticated
  using (user_id = (select auth.uid()));
create policy "diners remove their own recent restaurants"
  on public.recent_restaurants for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

-- Keeps an account's newest 10 rows (by last_opened_at, then restaurant id to break ties).
-- Called from the security-definer functions below, so it runs as their owner.
create function private.trim_recent_restaurants(p_user_id uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  delete from public.recent_restaurants rr
  where rr.user_id = p_user_id
    and rr.restaurant_id not in (
      select k.restaurant_id
      from public.recent_restaurants k
      where k.user_id = p_user_id
      order by k.last_opened_at desc, k.restaurant_id
      limit 10
    )
$$;

comment on function private.trim_recent_restaurants(uuid) is
  'Deletes all but the account''s newest 10 recent_restaurants rows.';

revoke all on function private.trim_recent_restaurants(uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- record_restaurant_open
-- ---------------------------------------------------------------------------------------------

create function public.record_restaurant_open(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_restaurant_id uuid;
begin
  select r.id into v_restaurant_id
  from public.restaurants r
  where r.slug = p_slug
    and r.status in ('live', 'paused');
  if v_restaurant_id is null then
    return;
  end if;

  -- clock_timestamp, not now(): two opens in one transaction keep their order.
  insert into public.recent_restaurants as rr (user_id, restaurant_id, last_opened_at)
  values (v_user_id, v_restaurant_id, clock_timestamp())
  on conflict (user_id, restaurant_id) do update set last_opened_at = excluded.last_opened_at;

  perform private.trim_recent_restaurants(v_user_id);
end;
$$;

comment on function public.record_restaurant_open(text) is
  'The caller (any account, anonymous sessions too) opened this live or paused restaurant: saves it as their most recent and keeps their newest 10. Unknown slugs and restaurants diners cannot see change nothing. Not joining: no guest profile, visit or consent. Call it with POST.';

-- ---------------------------------------------------------------------------------------------
-- get_my_recent_restaurants
-- ---------------------------------------------------------------------------------------------

create function public.get_my_recent_restaurants(p_limit integer default 3)
returns table (
  slug text,
  name text,
  logo_path text,
  theme jsonb,
  page_theme jsonb,
  status public.restaurant_status,
  last_opened_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.slug, r.name, r.logo_path, r.theme, r.page_theme, r.status, rr.last_opened_at
  from public.recent_restaurants rr
  join public.restaurants r on r.id = rr.restaurant_id
  where rr.user_id = (select auth.uid())
    and r.status in ('live', 'paused')
  order by rr.last_opened_at desc, r.name
  -- 1 to 10; anything else is brought into that range.
  limit least(greatest(coalesce(p_limit, 3), 1), 10)
$$;

comment on function public.get_my_recent_restaurants(integer) is
  'The restaurants the caller opened lately, newest first (MyRecentRestaurant): slug, name, logo_path, theme, page_theme, status, last_opened_at. Live and paused only. p_limit 1 to 10 (default 3). Any account, anonymous sessions too.';

-- ---------------------------------------------------------------------------------------------
-- redeem_merge_ticket: recent restaurants move too
-- ---------------------------------------------------------------------------------------------

-- As in 20261215233000_link_google_on_merge, with the recent restaurants moved after the chat
-- sessions (before a Google-only account is deleted with whatever is left on it).

create or replace function public.redeem_merge_ticket(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_ticket public.merge_tickets;
  v_from_anonymous boolean;
  v_from_google_only boolean := false;
  v_guest_id uuid;
  v_orders_moved integer;
  v_orders_skipped integer;
  v_push_tokens_moved integer;
  v_chat_sessions_moved integer;
  v_caller_phone_confirmed boolean;
  v_caller_email text;
  v_caller_email_confirmed boolean;
  v_google_email text;
  v_set_email boolean := false;
  v_google_linked boolean := false;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Malformed merge ticket' using errcode = '22023';
  end if;

  -- The row lock makes the ticket single use: a second redeem waits here, then sees it used.
  select * into v_ticket
  from public.merge_tickets t
  where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then
    raise exception 'Unknown merge ticket' using errcode = '22023';
  end if;
  if v_ticket.redeemed_at is not null then
    raise exception 'This merge ticket was already used' using errcode = '23514';
  end if;
  if v_ticket.expires_at <= now() then
    raise exception 'This merge ticket has expired'
      using errcode = '23514', hint = 'Create a new ticket from the anonymous session.';
  end if;
  if v_ticket.from_user_id = v_user_id then
    raise exception 'A merge ticket cannot be redeemed by the account that made it'
      using errcode = '23514';
  end if;
  select u.is_anonymous into v_from_anonymous from auth.users u where u.id = v_ticket.from_user_id;
  if v_from_anonymous is not true then
    v_from_google_only := private.is_google_only(v_ticket.from_user_id);
    if not v_from_google_only then
      raise exception 'The account that made this merge ticket is no longer anonymous'
        using errcode = '23514', hint = 'Nor is it an account that signed in only with Google.';
    end if;
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;

  -- Orders. An order's idempotency key is unique per account and never changes, so an order whose
  -- key the caller already used stays behind (counted as skipped). guest_id is null for an
  -- anonymous diner until they claim; it is set only where the caller's guest already has a
  -- relationship with that restaurant, so a merge never links a guest to a restaurant they have
  -- not claimed at.
  update public.orders o
  set
    user_id = v_user_id,
    guest_id = coalesce(o.guest_id, (
      select gr.guest_id
      from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.restaurant_id = o.restaurant_id
    ))
  where o.user_id = v_ticket.from_user_id
    and not exists (
      select 1
      from public.orders mine
      where mine.user_id = v_user_id and mine.idempotency_key = o.idempotency_key
    );
  get diagnostics v_orders_moved = row_count;

  select count(*) into v_orders_skipped
  from public.orders o
  where o.user_id = v_ticket.from_user_id;

  update public.push_tokens t
  set user_id = v_user_id
  where t.user_id = v_ticket.from_user_id;
  get diagnostics v_push_tokens_moved = row_count;

  -- AI chat sessions follow the same guest rule as orders.
  update public.chat_sessions c
  set
    user_id = v_user_id,
    guest_id = coalesce(c.guest_id, (
      select gr.guest_id
      from public.guest_restaurants gr
      where gr.guest_id = v_guest_id and gr.restaurant_id = c.restaurant_id
    ))
  where c.user_id = v_ticket.from_user_id;
  get diagnostics v_chat_sessions_moved = row_count;

  -- Recently opened restaurants: where both accounts opened the same one, the later time stays;
  -- then the caller keeps its newest 10.
  insert into public.recent_restaurants as rr (user_id, restaurant_id, last_opened_at)
  select v_user_id, f.restaurant_id, f.last_opened_at
  from public.recent_restaurants f
  where f.user_id = v_ticket.from_user_id
  on conflict (user_id, restaurant_id)
    do update set last_opened_at = greatest(rr.last_opened_at, excluded.last_opened_at);
  delete from public.recent_restaurants f where f.user_id = v_ticket.from_user_id;
  perform private.trim_recent_restaurants(v_user_id);

  update public.merge_tickets t
  set redeemed_at = now(), redeemed_by = v_user_id
  where t.token_hash = v_ticket.token_hash;

  -- Google: the sign-in moves to the caller only when the caller has a confirmed phone and will
  -- have a confirmed sign-in email (see the header).
  if v_from_google_only then
    select
      coalesce(u.phone, '') <> '' and u.phone_confirmed_at is not null,
      nullif(u.email, ''),
      u.email_confirmed_at is not null
    into v_caller_phone_confirmed, v_caller_email, v_caller_email_confirmed
    from auth.users u
    where u.id = v_user_id;

    -- identities.email is lower(identity_data ->> 'email'), generated by Supabase Auth.
    select i.email into v_google_email
    from auth.identities i
    where i.user_id = v_ticket.from_user_id
      and i.provider = 'google'
      and coalesce(i.email, '') <> ''
      and (i.identity_data -> 'email_verified') = 'true'::jsonb
    order by i.created_at
    limit 1;

    if v_caller_phone_confirmed then
      if v_caller_email is not null then
        v_google_linked := v_caller_email_confirmed;
      elsif v_google_email is not null and not exists (
        select 1
        from auth.users u
        where lower(u.email) = v_google_email
          and u.id <> v_user_id
          and u.id <> v_ticket.from_user_id
      ) then
        v_google_linked := true;
        v_set_email := true;
      end if;
    end if;

    if v_google_linked then
      update auth.identities i
      set user_id = v_user_id, updated_at = now()
      where i.user_id = v_ticket.from_user_id and i.provider = 'google';

      -- Nothing of the Google-only account is left (private.is_google_only, and the moves above).
      -- Its sessions and merge tickets, this one included, go with it.
      delete from auth.users u where u.id = v_ticket.from_user_id;

      -- What Supabase Auth's linkIdentity does: the Google email as the confirmed sign-in email
      -- when the caller had none, and the providers list from the caller's identities, oldest
      -- first.
      update auth.users u
      set
        email = case when v_set_email then v_google_email else u.email end,
        email_confirmed_at = case when v_set_email then now() else u.email_confirmed_at end,
        raw_user_meta_data = case
          when v_set_email then coalesce(u.raw_user_meta_data, '{}'::jsonb) || '{"email_verified": true}'::jsonb
          else u.raw_user_meta_data
        end,
        raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || (
          select jsonb_build_object('provider', p.providers -> 0, 'providers', p.providers)
          from (
            select jsonb_agg(f.provider order by f.first_at, f.provider) as providers
            from (
              select i.provider, min(i.created_at) as first_at
              from auth.identities i
              where i.user_id = v_user_id
              group by i.provider
            ) f
          ) p
        ),
        updated_at = now()
      where u.id = v_user_id;
    end if;
  end if;

  return jsonb_build_object(
    'orders_moved', v_orders_moved,
    'orders_skipped', v_orders_skipped,
    'push_tokens_moved', v_push_tokens_moved,
    'chat_sessions_moved', v_chat_sessions_moved,
    'google_linked', v_google_linked
  );
end;
$$;

comment on function public.redeem_merge_ticket(text) is
  'Non-anonymous accounts only. Moves the ticket''s account''s orders, push tokens, AI chat sessions and recently opened restaurants to the caller and marks the ticket used. A ticket from a Google-only account also moves its Google sign-in to a caller with a confirmed phone and deletes that account, when the caller ends up with a confirmed sign-in email (the Google email when it had none). Returns {orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved, google_linked}.';

-- ---------------------------------------------------------------------------------------------
-- Privileges: any signed-in account (anonymous sessions too), never anon or the service role
-- ---------------------------------------------------------------------------------------------

revoke all on function public.record_restaurant_open(text)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_recent_restaurants(integer)
  from public, anon, authenticated, service_role;

grant execute on function public.record_restaurant_open(text) to authenticated;
grant execute on function public.get_my_recent_restaurants(integer) to authenticated;
