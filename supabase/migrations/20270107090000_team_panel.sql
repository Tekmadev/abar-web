-- The Abar team's own panel (Tekmadev/abar-admin): who is on the team, what each of them did, and
-- the functions behind its first pages: Home, Sign-ups, Restaurants and Team. See
-- docs/DATA_MODEL.md, "The team's panel".
--
-- The panel holds no secret key. It calls these functions with the token of the person signed in,
-- and the database decides (private.team_guard): a current member of the team, a session that an
-- authenticator app's code confirmed and that has not been ended, a code no older than the device
-- is trusted for, and for the risky actions one typed in the last ten minutes. Anyone may read the
-- panel's code and call these functions; without all of that they answer nothing.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table private.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- An owner does everything. A viewer looks, without anyone's contact details.
  role text not null check (role in ('owner', 'viewer')),
  name text not null check (name = btrim(name) and length(name) between 1 and 60),
  added_by uuid,
  added_at timestamptz not null default now(),
  -- Set when they leave. The row stays, so the change log can still say who they were.
  removed_at timestamptz
);

comment on table private.team_members is
  'Who may use the Abar team''s panel. The first owner is added by hand (RUNBOOK, "The team''s panel").';

-- The devices the team is signed in on: one row per session, made after its first code.
create table private.team_sessions (
  session_id uuid primary key,
  user_id uuid not null references private.team_members (user_id) on delete cascade,
  -- Trusted: thirty days between codes. Otherwise twelve hours.
  trusted boolean not null,
  -- What the browser says it is, such as "Safari on iPhone".
  device text not null check (length(device) between 1 and 60),
  created_at timestamptz not null default now()
);

create index team_sessions_user_idx on private.team_sessions (user_id);

comment on table private.team_sessions is
  'The devices the Abar team is signed in on, and whether each is trusted for thirty days.';

create table private.team_log (
  seq bigint generated always as identity primary key,
  -- Plain ids and the name at the time, so the log survives people leaving.
  actor_user_id uuid not null,
  actor_name text not null,
  -- area.verb, for example lead.opened.
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_id uuid,
  -- Never a guest's or a sign-up's name, email or phone: a deleted sign-up is gone from here too.
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default clock_timestamp()
);

create index team_log_target_idx on private.team_log (target_id, seq desc);

comment on table private.team_log is
  'What the Abar team did in the panel. Only ever added to.';

create function private.team_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The team''s log is only ever added to' using errcode = '42501';
end;
$$;

create trigger team_log_append_only
  before update or delete or truncate on private.team_log
  for each statement execute function private.team_log_is_append_only();

-- What the team keeps about a sign-up, apart from the sign-up itself, which stays as it was sent.
create table private.lead_work (
  lead_id uuid primary key references public.restaurant_leads (id) on delete cascade,
  status text not null default 'new' check (status in ('new', 'contacted', 'joined', 'not_now')),
  starred boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table private.lead_work is
  'Where the team is with a sign-up. A sign-up without a row is new.';

create table private.lead_notes (
  -- Made by the page that sends it, so a retry writes it once.
  id uuid primary key,
  lead_id uuid not null references public.restaurant_leads (id) on delete cascade,
  author_name text not null,
  body text not null check (body = btrim(body) and length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index lead_notes_lead_idx on private.lead_notes (lead_id, created_at desc);

comment on table private.lead_notes is
  'The team''s notes about a sign-up. They go when the sign-up is deleted.';

alter table private.team_members enable row level security;
alter table private.team_sessions enable row level security;
alter table private.team_log enable row level security;
alter table private.lead_work enable row level security;
alter table private.lead_notes enable row level security;
revoke all on table private.team_members, private.team_sessions, private.team_log,
  private.lead_work, private.lead_notes
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------------------------

-- When this session last typed an authenticator's code, or null. The token is signed by Supabase
-- Auth, which writes the time into it.
create function private.team_code_at()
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
  where m ->> 'method' = 'totp' and (m ->> 'timestamp') ~ '^[0-9]{1,12}$'
$$;

-- The session the token belongs to, while it has not been ended.
create function private.team_session_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from auth.sessions s
  where s.id::text = (select auth.jwt()) ->> 'session_id'
    and s.user_id = (select auth.uid())
    and (s.not_after is null or s.not_after > now())
$$;

-- How long a code lasts on this device.
create function private.team_code_lasts(p_session_id uuid)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from private.team_sessions t where t.session_id = p_session_id and t.trusted
  ) then interval '30 days' else interval '12 hours' end
$$;

-- Where the person asking stands: 'none' (not on the team, or the session has ended), 'code' (their
-- password is right and a code is due) or 'in'.
create function private.team_state()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session_id uuid := private.team_session_id();
  v_code_at timestamptz := private.team_code_at();
begin
  if v_session_id is null or not exists (
    select 1 from private.team_members m
    where m.user_id = (select auth.uid()) and m.removed_at is null
  ) then
    return 'none';
  end if;
  if ((select auth.jwt()) ->> 'aal') is distinct from 'aal2'
    or v_code_at is null
    or v_code_at <= now() - private.team_code_lasts(v_session_id)
  then
    return 'code';
  end if;
  return 'in';
end;
$$;

-- Every function of the panel starts here. The message says what is missing, for the panel to act
-- on: team_none, team_code, team_owner_only or team_fresh_code.
create function private.team_guard(p_owner boolean, p_fresh boolean default false)
returns private.team_members
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_state text := private.team_state();
  v_member private.team_members;
begin
  if v_state <> 'in' then
    raise exception using errcode = '42501', message = 'team_' || v_state;
  end if;
  select * into strict v_member from private.team_members m where m.user_id = (select auth.uid());
  if p_owner and v_member.role <> 'owner' then
    raise exception using errcode = '42501', message = 'team_owner_only';
  end if;
  if p_fresh and private.team_code_at() <= now() - interval '10 minutes' then
    raise exception using errcode = '42501', message = 'team_fresh_code';
  end if;
  return v_member;
end;
$$;

create function private.team_record(
  p_member private.team_members, p_action text, p_target_id uuid default null,
  p_details jsonb default '{}'
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.team_log (actor_user_id, actor_name, action, target_id, details)
  values (p_member.user_id, p_member.name, p_action, p_target_id, coalesce(p_details, '{}'))
$$;

create function private.team_refusal(p_error text)
returns jsonb
language sql
immutable
set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;

-- Text typed into a search box, as a LIKE pattern that finds it anywhere.
create function private.team_search_pattern(p_search text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when btrim(coalesce(p_search, '')) = '' then null
    else '%' || replace(replace(replace(lower(btrim(left(p_search, 120))), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  end
$$;

-- ---------------------------------------------------------------------------------------------
-- Signing in, and the devices signed in
-- ---------------------------------------------------------------------------------------------

create function public.team_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_state text := private.team_state();
  v_member private.team_members;
begin
  if v_state = 'none' then
    return jsonb_build_object('state', 'none');
  end if;
  select * into strict v_member from private.team_members m where m.user_id = (select auth.uid());
  return jsonb_build_object(
    'state', v_state,
    'name', v_member.name,
    'role', v_member.role,
    -- Until when the risky actions need no new code.
    'fresh_until', private.team_code_at() + interval '10 minutes'
  );
end;
$$;

comment on function public.team_me() is
  'The Abar team''s panel: whether the caller is on the team, and whether a code is due.';

-- After a code: says whether to trust this device. Only right after one, so that nobody makes a
-- trusted device out of a session they found open.
create function public.team_start_session(p_trusted boolean, p_device text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(false, true);
  v_session_id uuid := private.team_session_id();
begin
  insert into private.team_sessions (session_id, user_id, trusted, device)
  values (
    v_session_id, v_member.user_id, coalesce(p_trusted, false),
    coalesce(nullif(left(btrim(p_device), 60), ''), 'Unknown device')
  )
  on conflict (session_id) do update
    set trusted = excluded.trusted, device = excluded.device;
  -- Sessions that ended leave the list.
  delete from private.team_sessions t
  where t.user_id = v_member.user_id
    and not exists (select 1 from auth.sessions s where s.id = t.session_id);
  perform private.team_record(
    v_member, 'device.signed_in', null, jsonb_build_object('trusted', coalesce(p_trusted, false))
  );
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_start_session(boolean, text) is
  'The Abar team''s panel: after an authenticator''s code, whether this device is trusted for thirty days.';

create function public.team_end_session(p_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(false);
  v_user_id uuid;
begin
  select t.user_id into v_user_id from private.team_sessions t where t.session_id = p_session_id;
  if v_user_id is null then
    return private.team_refusal('not_found');
  end if;
  if v_user_id <> v_member.user_id and v_member.role <> 'owner' then
    raise exception using errcode = '42501', message = 'team_owner_only';
  end if;
  delete from auth.sessions s where s.id = p_session_id and s.user_id = v_user_id;
  delete from private.team_sessions t where t.session_id = p_session_id;
  perform private.team_record(v_member, 'device.signed_out', v_user_id);
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_end_session(uuid) is
  'The Abar team''s panel: signs a device out. One''s own, or anyone''s for an owner.';

-- ---------------------------------------------------------------------------------------------
-- The team
-- ---------------------------------------------------------------------------------------------

create function public.team_members()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(false);
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'user_id', m.user_id,
        'name', m.name,
        'role', m.role,
        'you', m.user_id = v_member.user_id,
        'added_at', m.added_at,
        'authenticators', (
          select count(*) from auth.mfa_factors f
          where f.user_id = m.user_id and f.status = 'verified' and f.factor_type = 'totp'
        ),
        -- A viewer sees their own devices only.
        'devices', case when v_member.role = 'owner' or m.user_id = v_member.user_id then coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'session_id', t.session_id, 'device', t.device, 'trusted', t.trusted,
              'signed_in_at', t.created_at,
              'this_device', t.session_id = private.team_session_id()
            ) order by t.created_at desc
          )
          from private.team_sessions t
          join auth.sessions s on s.id = t.session_id
          where t.user_id = m.user_id
        ), '[]'::jsonb) else '[]'::jsonb end
      ) order by m.added_at, m.user_id
    )
    from private.team_members m
    where m.removed_at is null
  ), '[]'::jsonb);
end;
$$;

comment on function public.team_members() is
  'The Abar team''s panel: who is on the team, and the devices they are signed in on.';

-- The account is made first, in Supabase, for this alone. One that somebody has signed in with
-- before is refused: signing up is open on this project, so it could be anyone's who typed that
-- email. Somebody who was on the team before may come back.
create function public.team_add_member(p_email text, p_name text, p_role text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
  v_name text := btrim(coalesce(p_name, ''));
  v_user auth.users;
  v_before private.team_members;
begin
  if length(v_name) not between 1 and 60 or p_role is null or p_role not in ('owner', 'viewer') then
    raise exception 'A name and a role are required' using errcode = '22023';
  end if;
  select * into v_user from auth.users u
  where lower(u.email) = lower(btrim(p_email)) and not u.is_anonymous and u.deleted_at is null
  order by u.created_at limit 1;
  if v_user.id is null then
    return private.team_refusal('no_account');
  end if;
  select * into v_before from private.team_members m where m.user_id = v_user.id for update;
  if v_before.user_id is not null and v_before.removed_at is null then
    return private.team_refusal('already_member');
  end if;
  if v_user.email_confirmed_at is null
    or (v_before.user_id is null and v_user.last_sign_in_at is not null)
  then
    return private.team_refusal('used_account');
  end if;
  insert into private.team_members (user_id, role, name, added_by)
  values (v_user.id, p_role, v_name, v_member.user_id)
  on conflict (user_id) do update
    set role = excluded.role, name = excluded.name, added_by = excluded.added_by,
      added_at = now(), removed_at = null;
  perform private.team_record(
    v_member, 'member.added', v_user.id, jsonb_build_object('name', v_name, 'role', p_role)
  );
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_add_member(text, text, text) is
  'The Abar team''s panel: adds an account made for it to the team. Owners, with a new code.';

create function public.team_remove_member(p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
  v_leaving private.team_members;
begin
  -- One at a time, so that two owners removing each other cannot leave none.
  perform pg_advisory_xact_lock(hashtextextended('abar.team_members', 0));
  -- The caller may have been removed while waiting.
  v_member := private.team_guard(true, true);
  select * into v_leaving from private.team_members m
  where m.user_id = p_user_id and m.removed_at is null for update;
  if v_leaving.user_id is null then
    return private.team_refusal('not_found');
  end if;
  if v_leaving.user_id = v_member.user_id then
    return private.team_refusal('yourself');
  end if;
  update private.team_members m set removed_at = now() where m.user_id = p_user_id;
  delete from auth.sessions s where s.user_id = p_user_id;
  delete from private.team_sessions t where t.user_id = p_user_id;
  perform private.team_record(
    v_member, 'member.removed', p_user_id, jsonb_build_object('name', v_leaving.name)
  );
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_remove_member(uuid) is
  'The Abar team''s panel: takes somebody off the team and signs them out everywhere. Owners, with a new code. Nobody removes themselves, so an owner always stays.';

create function private.team_log_json(p_target_id uuid, p_before bigint, p_limit int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'seq', l.seq, 'at', l.created_at, 'who', l.actor_name, 'action', l.action,
      'target_id', l.target_id,
      -- A sign-up that still exists, or a restaurant.
      'target_name', coalesce(
        (select r.name from public.restaurants r where r.id = l.target_id),
        (select d.restaurant_name from public.restaurant_leads d where d.id = l.target_id)
      ),
      'details', l.details
    ) order by l.seq desc
  ), '[]'::jsonb)
  from (
    select * from private.team_log t
    where (p_target_id is null or t.target_id = p_target_id)
      and (p_before is null or t.seq < p_before)
    order by t.seq desc
    limit p_limit
  ) l
$$;

create function public.team_changes(p_before bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.team_guard(false);
  return private.team_log_json(null, p_before, 50);
end;
$$;

comment on function public.team_changes(bigint) is
  'The Abar team''s panel: what the team did, fifty at a time, newest first.';

-- ---------------------------------------------------------------------------------------------
-- Sign-ups
-- ---------------------------------------------------------------------------------------------

-- What a list shows: the restaurant, never the person.
create function private.team_lead_json(p_lead public.restaurant_leads)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_lead.id,
    'restaurant_name', p_lead.restaurant_name,
    'city', p_lead.city,
    'created_at', p_lead.created_at,
    'status', coalesce(w.status, 'new'),
    'starred', coalesce(w.starred, false),
    'withdrawn_at', p_lead.withdrawn_at
  )
  from (select 1) one
  left join private.lead_work w on w.lead_id = p_lead.id
$$;

create function public.team_leads(
  p_status text default null, p_search text default null, p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(false);
  v_pattern text := private.team_search_pattern(p_search);
  -- A whole email finds its sign-up, for an owner who was written to.
  v_email text := case when v_member.role = 'owner' and p_search like '%@%'
    then lower(btrim(p_search)) end;
begin
  return (
    with found as (
      select l, coalesce(w.status, 'new') as status, coalesce(w.starred, false) as starred
      from public.restaurant_leads l
      left join private.lead_work w on w.lead_id = l.id
      where v_pattern is null
        or lower(l.restaurant_name) like v_pattern
        or lower(l.city) like v_pattern
        or lower(l.email) = v_email
    ),
    picked as (
      select f.l from found f
      where p_status is null or f.status = p_status or (p_status = 'starred' and f.starred)
      order by (f.l).created_at desc, (f.l).id
      limit 50 offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'counts', (
        select jsonb_build_object(
          'all', count(*),
          'new', count(*) filter (where f.status = 'new'),
          'contacted', count(*) filter (where f.status = 'contacted'),
          'joined', count(*) filter (where f.status = 'joined'),
          'not_now', count(*) filter (where f.status = 'not_now'),
          'starred', count(*) filter (where f.starred)
        ) from found f
      ),
      'leads', coalesce((
        select jsonb_agg(
          private.team_lead_json(p.l) order by (p.l).created_at desc, (p.l).id
        ) from picked p
      ), '[]'::jsonb)
    )
  );
end;
$$;

comment on function public.team_leads(text, text, int) is
  'The Abar team''s panel: restaurants that signed up, fifty at a time, without contact details.';

create function public.team_lead(p_lead_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lead public.restaurant_leads;
begin
  perform private.team_guard(false);
  select * into v_lead from public.restaurant_leads l where l.id = p_lead_id;
  if v_lead.id is null then
    return null;
  end if;
  return private.team_lead_json(v_lead) || jsonb_build_object(
    'locale', v_lead.locale,
    'has_phone', v_lead.phone is not null,
    'news_opt_in', v_lead.news_opt_in,
    'came_from', coalesce(v_lead.utm_source, v_lead.referrer_host),
    'campaign', v_lead.utm_campaign,
    'device_class', v_lead.device_class,
    'terms_version', v_lead.terms_version,
    'privacy_version', v_lead.privacy_version,
    'notes', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', n.id, 'who', n.author_name, 'body', n.body, 'at', n.created_at)
        order by n.created_at desc, n.id
      ) from private.lead_notes n where n.lead_id = p_lead_id
    ), '[]'::jsonb),
    'log', private.team_log_json(p_lead_id, null, 20)
  );
end;
$$;

comment on function public.team_lead(uuid) is
  'The Abar team''s panel: one sign-up, its notes and its log, without contact details.';

create function public.team_open_lead_contact(p_lead_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
  v_lead public.restaurant_leads;
begin
  select * into v_lead from public.restaurant_leads l where l.id = p_lead_id;
  if v_lead.id is null then
    return null;
  end if;
  perform private.team_record(v_member, 'lead.opened', p_lead_id);
  return jsonb_build_object(
    'contact_name', v_lead.contact_name, 'email', v_lead.email, 'phone', v_lead.phone
  );
end;
$$;

comment on function public.team_open_lead_contact(uuid) is
  'The Abar team''s panel: who signed up and how to reach them. Owners only, and every look is logged.';

create function public.team_update_lead(p_lead_id uuid, p_status text, p_starred boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
  v_before private.lead_work;
begin
  if p_status is null or p_status not in ('new', 'contacted', 'joined', 'not_now')
    or p_starred is null
  then
    raise exception 'A known status and the star are required' using errcode = '22023';
  end if;
  perform 1 from public.restaurant_leads l where l.id = p_lead_id for update;
  if not found then
    return private.team_refusal('not_found');
  end if;
  select * into v_before from private.lead_work w where w.lead_id = p_lead_id;
  insert into private.lead_work (lead_id, status, starred)
  values (p_lead_id, p_status, p_starred)
  on conflict (lead_id) do update
    set status = excluded.status, starred = excluded.starred, updated_at = now();
  if coalesce(v_before.status, 'new') <> p_status then
    perform private.team_record(
      v_member, 'lead.status_changed', p_lead_id,
      jsonb_build_object('from', coalesce(v_before.status, 'new'), 'to', p_status)
    );
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_update_lead(uuid, text, boolean) is
  'The Abar team''s panel: where the team is with a sign-up. Owners only.';

create function public.team_add_lead_note(p_note_id uuid, p_lead_id uuid, p_body text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
  v_body text := btrim(coalesce(p_body, ''));
begin
  if p_note_id is null or length(v_body) not between 1 and 1000 then
    raise exception 'A note has 1 to 1000 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.restaurant_leads l where l.id = p_lead_id) then
    return private.team_refusal('not_found');
  end if;
  insert into private.lead_notes (id, lead_id, author_name, body)
  values (p_note_id, p_lead_id, v_member.name, v_body)
  on conflict (id) do nothing;
  if found then
    perform private.team_record(v_member, 'lead.note_added', p_lead_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_add_lead_note(uuid, uuid, text) is
  'The Abar team''s panel: a note on a sign-up. The id comes from the page, so a retry writes it once.';

create function public.team_delete_lead_note(p_note_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
  v_lead_id uuid;
begin
  delete from private.lead_notes n where n.id = p_note_id returning n.lead_id into v_lead_id;
  if v_lead_id is null then
    return private.team_refusal('not_found');
  end if;
  perform private.team_record(v_member, 'lead.note_deleted', v_lead_id);
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_delete_lead_note(uuid) is
  'The Abar team''s panel: takes a note off a sign-up.';

-- They asked not to be written to. It is not undone here: only they can give their consent again.
create function public.team_withdraw_lead(p_lead_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
begin
  if not exists (select 1 from public.restaurant_leads l where l.id = p_lead_id) then
    return private.team_refusal('not_found');
  end if;
  update public.restaurant_leads l set withdrawn_at = now()
  where l.id = p_lead_id and l.withdrawn_at is null;
  if found then
    perform private.team_record(v_member, 'lead.withdrawn', p_lead_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_withdraw_lead(uuid) is
  'The Abar team''s panel: marks a sign-up that asked not to be contacted. Owners only.';

create function public.team_delete_lead(p_lead_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
begin
  delete from public.restaurant_leads l where l.id = p_lead_id;
  if not found then
    return private.team_refusal('not_found');
  end if;
  perform private.team_record(v_member, 'lead.deleted', p_lead_id);
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_delete_lead(uuid) is
  'The Abar team''s panel: erases a sign-up with its notes, for good. Owners, with a new code.';

-- ---------------------------------------------------------------------------------------------
-- Restaurants
-- ---------------------------------------------------------------------------------------------

-- 'deleted' is what the panel calls a draft its owner deleted.
create function private.team_restaurant_status(p_restaurant public.restaurants)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_restaurant.deleted_at is not null then 'deleted'
    else p_restaurant.status::text end
$$;

create function public.team_restaurants(
  p_status text default null, p_search text default null, p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pattern text := private.team_search_pattern(p_search);
begin
  perform private.team_guard(false);
  return (
    with found as (
      select r.id, r.name, r.slug, r.city, r.created_at, private.team_restaurant_status(r) as status
      from public.restaurants r
      where v_pattern is null
        or lower(r.name) like v_pattern or lower(r.city) like v_pattern or r.slug like v_pattern
    ),
    picked as (
      select * from found f
      where p_status is null or f.status = p_status
      order by f.created_at desc, f.id
      limit 50 offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'counts', (
        select jsonb_build_object(
          'all', count(*),
          'live', count(*) filter (where f.status = 'live'),
          'paused', count(*) filter (where f.status = 'paused'),
          'draft', count(*) filter (where f.status = 'draft'),
          'deleted', count(*) filter (where f.status = 'deleted')
        ) from found f
      ),
      'restaurants', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id, 'name', p.name, 'slug', p.slug, 'city', p.city, 'status', p.status,
            'created_at', p.created_at,
            'orders_week', (
              select count(*) from public.orders o
              where o.restaurant_id = p.id and o.status <> 'cancelled'
                and o.created_at > now() - interval '7 days'
            )
          ) order by p.created_at desc, p.id
        ) from picked p
      ), '[]'::jsonb)
    )
  );
end;
$$;

comment on function public.team_restaurants(text, text, int) is
  'The Abar team''s panel: every restaurant, deleted ones included, fifty at a time.';

create function public.team_restaurant(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants;
begin
  perform private.team_guard(false);
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id;
  if v_restaurant.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_restaurant.id,
    'name', v_restaurant.name,
    'slug', v_restaurant.slug,
    'status', private.team_restaurant_status(v_restaurant),
    'city', v_restaurant.city,
    'region', v_restaurant.region,
    'cuisine', v_restaurant.cuisine,
    'timezone', v_restaurant.timezone,
    'currency', v_restaurant.currency,
    'ordering_mode', v_restaurant.ordering_mode,
    'cents_per_point', private.cents_per_point(v_restaurant.settings),
    'created_at', v_restaurant.created_at,
    'opened_at', v_restaurant.opened_at,
    'deleted_at', v_restaurant.deleted_at,
    'members', (
      select count(*) from public.restaurant_members m where m.restaurant_id = v_restaurant.id
    ),
    'staff', (
      select count(*) from public.staff s where s.restaurant_id = v_restaurant.id and s.active
    ),
    'tables', (
      select count(*) from public.dining_tables t where t.restaurant_id = v_restaurant.id and t.active
    ),
    'screens', coalesce((
      select jsonb_agg(
        jsonb_build_object('label', d.label, 'last_seen_at', d.last_seen_at)
        order by d.created_at, d.id
      )
      from public.devices d
      where d.restaurant_id = v_restaurant.id and d.revoked_at is null
        and d.auth_user_id is not null
    ), '[]'::jsonb),
    'dishes', (
      select count(*) from public.menu_items i
      join public.menu_sections s on s.id = i.section_id
      join public.menus m on m.id = s.menu_id
      where m.restaurant_id = v_restaurant.id and m.status = 'published'
    ),
    'guests', (
      select count(*) from public.guest_restaurants g where g.restaurant_id = v_restaurant.id
    ),
    'month', (
      select jsonb_build_object(
        'orders', count(*), 'order_cents', coalesce(sum(o.subtotal_cents), 0)
      )
      from public.orders o
      where o.restaurant_id = v_restaurant.id and o.status <> 'cancelled'
        and o.created_at > now() - interval '30 days'
    ) || jsonb_build_object(
      'visits', (
        select count(*) from private.visit_days v
        where v.restaurant_id = v_restaurant.id
          and v.day > (now() at time zone v_restaurant.timezone)::date - 30
      )
    ),
    'log', private.team_log_json(v_restaurant.id, null, 20)
  );
end;
$$;

comment on function public.team_restaurant(uuid) is
  'The Abar team''s panel: one restaurant, its last thirty days and what the team did to it.';

create function public.team_open_restaurant_contact(p_restaurant_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true);
begin
  if not exists (select 1 from public.restaurants r where r.id = p_restaurant_id) then
    return null;
  end if;
  perform private.team_record(v_member, 'restaurant.contact_opened', p_restaurant_id);
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'role', m.role, 'email', u.email,
        'phone', case when u.phone <> '' then '+' || ltrim(u.phone, '+') end
      ) order by m.role, m.created_at, m.id
    )
    from public.restaurant_members m
    join auth.users u on u.id = m.user_id
    where m.restaurant_id = p_restaurant_id
  ), '[]'::jsonb);
end;
$$;

comment on function public.team_open_restaurant_contact(uuid) is
  'The Abar team''s panel: how to reach the people who run a restaurant. Owners only, and every look is logged.';

create function public.team_set_restaurant_paused(p_restaurant_id uuid, p_paused boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
  v_restaurant public.restaurants;
  v_next public.restaurant_status := case when p_paused then 'paused' else 'live' end;
begin
  if p_paused is null then
    raise exception 'p_paused is required' using errcode = '22023';
  end if;
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id for update;
  if v_restaurant.id is null then
    return private.team_refusal('not_found');
  end if;
  if v_restaurant.status = 'draft' then
    return private.team_refusal('not_open');
  end if;
  if v_restaurant.status <> v_next then
    update public.restaurants r set status = v_next where r.id = p_restaurant_id;
    -- In the restaurant's own log too: it is theirs.
    perform private.audit(
      p_restaurant_id, case when p_paused then 'restaurant.paused' else 'restaurant.resumed' end,
      'restaurants', p_restaurant_id, jsonb_build_object('by', 'abar')
    );
    perform private.team_record(
      v_member, case when p_paused then 'restaurant.paused' else 'restaurant.resumed' end,
      p_restaurant_id
    );
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_set_restaurant_paused(uuid, boolean) is
  'The Abar team''s panel: closes a restaurant for a while, or opens it again, as its owner can. Owners, with a new code.';

create function public.team_set_points_rate(p_restaurant_id uuid, p_cents_per_point int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
  v_restaurant public.restaurants;
  v_from int;
begin
  if p_cents_per_point is null or p_cents_per_point not between 0 and 100000 then
    raise exception 'A point costs 0 to 100000 cents' using errcode = '22023';
  end if;
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id for update;
  if v_restaurant.id is null or v_restaurant.deleted_at is not null then
    return private.team_refusal('not_found');
  end if;
  v_from := private.cents_per_point(v_restaurant.settings);
  if v_from <> p_cents_per_point then
    update public.restaurants r
    set settings = r.settings || jsonb_build_object('centsPerPoint', p_cents_per_point)
    where r.id = p_restaurant_id;
    perform private.audit(
      p_restaurant_id, 'restaurant.points_rate_changed', 'restaurants', p_restaurant_id,
      jsonb_build_object('by', 'abar', 'from', v_from, 'to', p_cents_per_point)
    );
    perform private.team_record(
      v_member, 'restaurant.points_rate_changed', p_restaurant_id,
      jsonb_build_object('from', v_from, 'to', p_cents_per_point)
    );
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_set_points_rate(uuid, int) is
  'The Abar team''s panel: how many cents a guest spends for a point (0: no points). Points already given stay. Owners, with a new code.';

-- Brings back a restaurant its owner deleted (delete_restaurant): closed, with its people, menu,
-- codes, guests and points. The owner opens it again and sets the Orders screens up anew.
create function public.team_restore_restaurant(p_restaurant_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member private.team_members := private.team_guard(true, true);
  v_restaurant public.restaurants;
  v_last jsonb;
  v_slug text;
begin
  select * into v_restaurant from public.restaurants r where r.id = p_restaurant_id for update;
  if v_restaurant.id is null then
    return private.team_refusal('not_found');
  end if;
  if v_restaurant.deleted_at is null then
    return private.team_refusal('not_deleted');
  end if;
  select l.details into v_last from public.audit_log l
  where l.restaurant_id = p_restaurant_id and l.action = 'restaurant.deleted'
  order by l.seq desc limit 1;
  -- Somebody has to run it: an owner who still has their account.
  if v_last is null or not exists (
    select 1 from jsonb_array_elements(v_last -> 'members') m
    join auth.users u on u.id = (m ->> 'user_id')::uuid
    where m ->> 'role' = 'owner'
  ) then
    return private.team_refusal('no_owner');
  end if;
  v_slug := v_last ->> 'slug';
  if exists (
    select 1 from public.restaurants r where r.slug = v_slug and r.id <> p_restaurant_id
  ) then
    return private.team_refusal('address_taken');
  end if;

  update public.restaurants r
  set
    deleted_at = null,
    slug = v_slug,
    status = (case when v_last ->> 'status' = 'draft' then 'draft' else 'paused' end)::public.restaurant_status
  where r.id = p_restaurant_id;
  insert into public.restaurant_members (restaurant_id, user_id, role)
  select p_restaurant_id, u.id, (m ->> 'role')::public.member_role
  from jsonb_array_elements(v_last -> 'members') m
  join auth.users u on u.id = (m ->> 'user_id')::uuid;
  perform private.audit(
    p_restaurant_id, 'restaurant.restored', 'restaurants', p_restaurant_id,
    jsonb_build_object('by', 'abar')
  );
  perform private.team_record(v_member, 'restaurant.restored', p_restaurant_id);
  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.team_restore_restaurant(uuid) is
  'The Abar team''s panel: brings back a restaurant its owner deleted, closed. Owners, with a new code.';

-- ---------------------------------------------------------------------------------------------
-- Home
-- ---------------------------------------------------------------------------------------------

create function public.team_home()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_week timestamptz := now() - interval '7 days';
  v_before timestamptz := now() - interval '14 days';
begin
  perform private.team_guard(false);
  return jsonb_build_object(
    'leads', (
      select jsonb_build_object(
        'all', count(*),
        'new', count(*) filter (where coalesce(w.status, 'new') = 'new' and l.withdrawn_at is null),
        'week', count(*) filter (where l.created_at > v_week),
        'week_before', count(*) filter (where l.created_at > v_before and l.created_at <= v_week)
      )
      from public.restaurant_leads l left join private.lead_work w on w.lead_id = l.id
    ),
    'restaurants', (
      select jsonb_build_object(
        'live', count(*) filter (where r.status = 'live'),
        'paused', count(*) filter (where r.status = 'paused'),
        'draft', count(*) filter (where r.status = 'draft' and r.deleted_at is null)
      ) from public.restaurants r
    ),
    'orders', (
      select jsonb_build_object(
        'week', count(*) filter (where o.created_at > v_week),
        'week_before', count(*) filter (where o.created_at <= v_week)
      ) from public.orders o where o.created_at > v_before and o.status <> 'cancelled'
    ),
    'guests', (
      select jsonb_build_object(
        'all', count(*),
        'week', count(*) filter (where g.created_at > v_week),
        'week_before', count(*) filter (where g.created_at > v_before and g.created_at <= v_week)
      ) from public.guests g
    ),
    -- What waits for the team, the longest first.
    'waiting', coalesce((
      select jsonb_agg(private.team_lead_json(x.l) order by (x.l).created_at)
      from (
        select l from public.restaurant_leads l
        left join private.lead_work w on w.lead_id = l.id
        where coalesce(w.status, 'new') = 'new' and l.withdrawn_at is null
        order by l.created_at limit 5
      ) x
    ), '[]'::jsonb),
    'log', private.team_log_json(null, null, 5)
  );
end;
$$;

comment on function public.team_home() is
  'The Abar team''s panel: the last seven days beside the seven before, and the sign-ups that wait.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname like 'team\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  -- Signed-in people may call the public ones; private.team_guard turns away all but the team.
  for f in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'team\_%'
  loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
