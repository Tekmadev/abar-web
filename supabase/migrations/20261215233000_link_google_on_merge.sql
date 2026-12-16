-- Linking Google to an existing phone account (Shajeed, 2026-12-15). See docs/DATA_MODEL.md,
-- "Linking Google to a phone account".
--
-- A diner who signed up with their phone and later taps "Continue with Google" gets a second,
-- Google-only account from Supabase Auth. Supabase links by email only to an account with a
-- confirmed sign-in email, and a phone account has none (the email typed at sign-up is kept in
-- guests). When the diner then enters their number, the web and the app find it taken. Now, still
-- signed in with Google, they make a merge ticket; they sign in to the phone account with a texted
-- code; and redeeming the ticket moves the Google sign-in onto the phone account and removes the
-- empty Google-only account. The next "Continue with Google" opens the phone account.
--
-- * private.is_google_only(user): an account that signed in only with Google and has nothing the
--   merge cannot move: not anonymous, no confirmed phone, only Google identities, no guest profile
--   and no restaurant membership.
-- * create_merge_ticket(): also for a Google-only account. Anonymous sessions as before.
-- * redeem_merge_ticket(token): moves the things as before. Then, for a ticket from a Google-only
--   account and a caller with a confirmed phone, it moves the Google identities to the caller,
--   deletes the Google-only account, and gives the caller the Google email as its confirmed
--   sign-in email when it has none. It answers google_linked.
--
-- The email step matters. Supabase Auth's own linking (linkIdentity) sets the email the same way.
-- Without a confirmed email, Supabase's next Google sign-in would treat the account as unconfirmed
-- and remove its other identities, the phone included (RemoveUnconfirmedIdentities in
-- supabase/auth). So when the email cannot be set (another account uses it, Google did not verify
-- it, or the caller has an unconfirmed email of its own), sign-in stays as it was: the things still
-- move, google_linked is false and the Google-only account stays.

-- ---------------------------------------------------------------------------------------------
-- private.is_google_only
-- ---------------------------------------------------------------------------------------------

create function private.is_google_only(p_user_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    exists (
      select 1
      from auth.users u
      where u.id = p_user_id
        and not coalesce(u.is_anonymous, false)
        and (coalesce(u.phone, '') = '' or u.phone_confirmed_at is null)
    )
    and exists (
      select 1 from auth.identities i where i.user_id = p_user_id and i.provider = 'google'
    )
    and not exists (
      select 1 from auth.identities i where i.user_id = p_user_id and i.provider <> 'google'
    )
    and not exists (select 1 from public.guests g where g.user_id = p_user_id)
    and not exists (select 1 from public.restaurant_members m where m.user_id = p_user_id)
$$;

comment on function private.is_google_only(uuid) is
  'True for an account that signed in only with Google and has nothing a merge cannot move: not anonymous, no confirmed phone, only Google identities (at least one), no guest profile and no restaurant membership.';

revoke all on function private.is_google_only(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- create_merge_ticket
-- ---------------------------------------------------------------------------------------------

create or replace function public.create_merge_ticket()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
  v_jwt_anonymous boolean := coalesce(((select auth.jwt()) -> 'is_anonymous') = 'true'::jsonb, false);
  v_account_anonymous boolean;
  v_token text;
begin
  select coalesce(u.is_anonymous, false) into v_account_anonymous
  from auth.users u
  where u.id = v_user_id;

  -- An anonymous session (the token and the account agree), or a Google-only account.
  if not (
    (v_jwt_anonymous and v_account_anonymous)
    or (not v_jwt_anonymous and not v_account_anonymous and private.is_google_only(v_user_id))
  ) then
    raise exception 'Only an anonymous session can do this'
      using errcode = '42501', hint = 'Or an account that signed in only with Google.';
  end if;

  -- One at a time per account, so the limit holds under concurrent calls.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('abar.merge_ticket:' || v_user_id::text, 0)
  );

  if (
    select count(*)
    from public.merge_tickets t
    where t.from_user_id = v_user_id and t.redeemed_at is null and t.expires_at > now()
  ) >= 5 then
    raise exception 'Too many open merge tickets'
      using errcode = '23514', hint = 'Use an open ticket, or wait for one to expire (10 minutes).';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.merge_tickets (token_hash, from_user_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_user_id, now() + interval '10 minutes');
  return v_token;
end;
$$;

comment on function public.create_merge_ticket() is
  'Anonymous sessions and Google-only accounts (private.is_google_only). Returns a single-use token (64 lowercase hex characters) that expires in 10 minutes; only its SHA-256 is stored. At most 5 open tickets per account.';

-- ---------------------------------------------------------------------------------------------
-- redeem_merge_ticket
-- ---------------------------------------------------------------------------------------------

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
  'Non-anonymous accounts only. Moves the ticket''s account''s orders, push tokens and AI chat sessions to the caller and marks the ticket used. A ticket from a Google-only account also moves its Google sign-in to a caller with a confirmed phone and deletes that account, when the caller ends up with a confirmed sign-in email (the Google email when it had none). Returns {orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved, google_linked}.';
