-- The Abar team's panel (20270107090000_team_panel): who gets in, what an owner and a viewer may
-- do, the ten minutes a risky action allows, and the log that keeps it all. Every name, email and
-- number is fictional.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(135);

-- ---------------------------------------------------------------------------------------------
-- The team: Ola owns it, Vic looks, Gone has left; and accounts that are not on it
-- ---------------------------------------------------------------------------------------------

insert into auth.users (id, aud, role, email, email_confirmed_at, last_sign_in_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select tests.uid(u.name), 'authenticated', 'authenticated', u.email,
  case when u.confirmed then now() end, case when u.used then now() end, '{}', '{}', now(), now()
from (values
  ('ola', 'ola@example.test', true, true),
  ('vic', 'vic@example.test', true, true),
  ('gone', 'gone@example.test', true, true),
  ('fresh', 'fresh@example.test', true, false),
  ('used', 'used@example.test', true, true),
  ('unconfirmed', 'unconfirmed@example.test', false, false)
) as u(name, email, confirmed, used);

insert into private.team_members (user_id, role, name, removed_at) values
  (tests.uid('ola'), 'owner', 'Ola', null),
  (tests.uid('vic'), 'viewer', 'Vic', null),
  (tests.uid('gone'), 'owner', 'Gone', now());

insert into auth.sessions (id, user_id, created_at, updated_at)
select tests.uid('session_' || n), tests.uid(n), now(), now()
from unnest(array['ola', 'vic', 'gone', 'owner_a']) n;
insert into auth.sessions (id, user_id, created_at, updated_at)
values (tests.uid('session_ola_phone'), tests.uid('ola'), now(), now());

-- Act as somebody whose session typed a code this long ago (null: never, so aal1).
create function tests.as_team(p_user text, p_code_age interval default '1 minute', p_session text default null)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', tests.uid(p_user), 'role', 'authenticated', 'is_anonymous', false,
      'session_id', tests.uid(coalesce(p_session, 'session_' || p_user)),
      'aal', case when p_code_age is null then 'aal1' else 'aal2' end,
      'amr', jsonb_build_array(
        jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)
      ) || case when p_code_age is null then '[]'::jsonb else jsonb_build_array(
        jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now() - p_code_age)::bigint)
      ) end
    )::text,
    true
  );
end;
$$;
grant execute on function tests.as_team(text, interval, text) to anon, authenticated, service_role;

insert into public.restaurant_leads (id, restaurant_name, contact_name, email, phone, city,
  source_path, invite_wording_version, invite_wording_hash, terms_version, privacy_version,
  utm_source, created_at)
values
  (tests.uid('lead_1'), 'Test Bistro', 'Asha Test', 'asha@example.test', '+14165550111', 'Ottawa',
    '/', 'invite-v2', repeat('a', 64), 'terms-2026-12', 'privacy-2026-12', 'instagram',
    now() - interval '10 days'),
  (tests.uid('lead_2'), '100% Noodles', 'Ben Test', 'ben@example.test', null, 'Toronto',
    '/', 'invite-v2', repeat('a', 64), 'terms-2026-12', 'privacy-2026-12', null,
    now() - interval '1 day');

-- ---------------------------------------------------------------------------------------------
-- The tables are closed to everybody
-- ---------------------------------------------------------------------------------------------

select ok(c.relrowsecurity, c.relname || ' has row level security on')
from pg_class c
where c.oid in (
  'private.team_members'::regclass, 'private.team_sessions'::regclass, 'private.team_log'::regclass,
  'private.lead_work'::regclass, 'private.lead_notes'::regclass
) order by c.relname;

select is(
  (select count(*)::int
   from unnest(array['team_members', 'team_sessions', 'team_log', 'lead_work', 'lead_notes']) t
   cross join unnest(array['anon', 'authenticated', 'service_role']) r
   cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
   where has_table_privilege(r, 'private.' || t, p)),
  0, 'and no client role, nor server code, has any privilege on them'
);
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   cross join unnest(array['anon', 'authenticated', 'service_role']) r
   where n.nspname = 'private' and p.proname like 'team\_%'
     and has_function_privilege(r, p.oid, 'execute')),
  0, 'nor may they call the helpers behind the panel'
);

-- ---------------------------------------------------------------------------------------------
-- Every function turns away whoever is not in
-- ---------------------------------------------------------------------------------------------

create temporary table calls (n int generated always as identity, sql text, owner boolean, fresh boolean);
grant select on calls to authenticated;
insert into calls (sql, owner, fresh) values
  ('select public.team_home()', false, false),
  ('select public.team_leads()', false, false),
  (format('select public.team_lead(%L)', tests.uid('lead_1')), false, false),
  ('select public.team_restaurants()', false, false),
  (format('select public.team_restaurant(%L)', tests.uid('rest_a')), false, false),
  ('select public.team_members()', false, false),
  ('select public.team_changes()', false, false),
  (format('select public.team_end_session(%L)', gen_random_uuid()), false, false),
  (format('select public.team_open_lead_contact(%L)', gen_random_uuid()), true, false),
  (format('select public.team_update_lead(%L, %L, false)', gen_random_uuid(), 'new'), true, false),
  (format('select public.team_add_lead_note(%L, %L, %L)', gen_random_uuid(), gen_random_uuid(), 'x'), true, false),
  (format('select public.team_delete_lead_note(%L)', gen_random_uuid()), true, false),
  (format('select public.team_withdraw_lead(%L)', gen_random_uuid()), true, false),
  (format('select public.team_open_restaurant_contact(%L)', gen_random_uuid()), true, false),
  (format('select public.team_delete_lead(%L)', gen_random_uuid()), true, true),
  (format('select public.team_set_restaurant_paused(%L, true)', gen_random_uuid()), true, true),
  (format('select public.team_set_points_rate(%L, 10)', gen_random_uuid()), true, true),
  (format('select public.team_restore_restaurant(%L)', gen_random_uuid()), true, true),
  (format('select public.team_remove_member(%L)', gen_random_uuid()), true, true),
  ('select public.team_add_member(''nobody@example.test'', ''Nobody'', ''viewer'')', true, true);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'team\_%'
     and p.proname not in ('team_me', 'team_start_session')
     and not exists (select 1 from calls c where c.sql like '%' || p.proname || '(%')),
  0, 'the list below holds every function of the panel'
);

select tests.as_team('owner_a');
select throws_ok(c.sql, '42501', 'team_none', 'a restaurant''s owner: ' || c.sql) from calls c order by c.n;

select tests.as_team('ola', null);
select throws_ok(c.sql, '42501', 'team_code', 'a password without a code: ' || c.sql) from calls c order by c.n;

select tests.as_team('vic');
select throws_ok(c.sql, '42501', 'team_owner_only', 'a viewer: ' || c.sql)
from calls c where c.owner order by c.n;
select lives_ok(c.sql, 'a viewer may look: ' || c.sql) from calls c where not c.owner order by c.n;

select tests.as_team('ola', '11 minutes');
select throws_ok(c.sql, '42501', 'team_fresh_code', 'an older code: ' || c.sql)
from calls c where c.fresh order by c.n;

-- ---------------------------------------------------------------------------------------------
-- Where a session stands
-- ---------------------------------------------------------------------------------------------

select tests.as_team('ola', null);
select is(public.team_me() ->> 'state', 'code', 'after the password a code is due');
select tests.as_team('ola');
select is(public.team_me() ->> 'state', 'in', 'after the code she is in');
select tests.as_team('gone');
select is(public.team_me(), '{"state": "none"}'::jsonb, 'whoever left is nobody');
select tests.as_team('ola', '1 minute', 'session_that_ended');
select is(public.team_me(), '{"state": "none"}'::jsonb, 'nor is a session that has ended, though its token still runs');
select tests.as_team('ola', '1 minute', 'session_vic');
select is(public.team_me() ->> 'state', 'none', 'nor somebody else''s session');

select tests.as_team('ola', '13 hours');
select is(public.team_me() ->> 'state', 'code', 'a device that is not trusted asks again after twelve hours');
select throws_ok(
  $$select public.team_start_session(true, 'Safari on iPhone')$$, '42501', 'team_code',
  'and cannot be made a trusted one without a code'
);
select tests.as_team('ola', '11 minutes');
select throws_ok(
  $$select public.team_start_session(true, 'Safari on iPhone')$$, '42501', 'team_fresh_code',
  'nor with an old one'
);
select tests.as_team('ola');
select is(public.team_start_session(true, 'Safari on iPhone'), '{"ok": true}'::jsonb, 'right after a code it can');
select tests.as_team('ola', '29 days');
select is(public.team_me() ->> 'state', 'in', 'a trusted device stays in for thirty days');
select tests.as_team('ola', '31 days');
select is(public.team_me() ->> 'state', 'code', 'and then asks for a code');

-- ---------------------------------------------------------------------------------------------
-- Sign-ups
-- ---------------------------------------------------------------------------------------------

select tests.as_team('vic');
select is(
  (select public.team_leads()::text || public.team_lead(tests.uid('lead_1'))::text || public.team_home()::text)
    ~* 'asha|ben test|example\.test|5550111',
  false, 'no list, page or number shows who signed up'
);
select is(public.team_leads() -> 'counts' ->> 'new', '2', 'a sign-up starts as new');
select is(
  jsonb_path_query_array(public.team_leads(null, '100%'), '$.leads[*].restaurant_name'),
  '["100% Noodles"]'::jsonb, 'a search takes % as it is'
);
select is(
  jsonb_array_length(public.team_leads(null, 'asha@example.test') -> 'leads'), 0,
  'a viewer cannot find out whose email signed up'
);
select tests.as_team('ola', '1 hour');
select is(
  jsonb_path_query_array(public.team_leads(null, ' Asha@Example.test '), '$.leads[*].restaurant_name'),
  '["Test Bistro"]'::jsonb, 'an owner finds a sign-up by its whole email'
);
select is(
  public.team_open_lead_contact(tests.uid('lead_1')),
  '{"contact_name": "Asha Test", "email": "asha@example.test", "phone": "+14165550111"}'::jsonb,
  'an owner opens the contact details'
);
select is(
  public.team_changes() -> 0 ->> 'action', 'lead.opened', 'and the log says so'
);
select is(public.team_update_lead(tests.uid('lead_1'), 'contacted', true), '{"ok": true}'::jsonb, 'moved on, with a star');
select is(
  jsonb_path_query_array(public.team_leads('contacted'), '$.leads[*].restaurant_name'),
  '["Test Bistro"]'::jsonb, 'found under its status'
);
select is(jsonb_array_length(public.team_leads('starred') -> 'leads'), 1, 'and under the stars');
select throws_ok(
  format('select public.team_update_lead(%L, %L, true)', tests.uid('lead_1'), 'lost'), '22023', null,
  'only a known status'
);
select public.team_add_lead_note(tests.uid('note_1'), tests.uid('lead_1'), ' Call on Monday ');
select public.team_add_lead_note(tests.uid('note_1'), tests.uid('lead_1'), ' Call on Monday ');
select is(
  jsonb_path_query_array(public.team_lead(tests.uid('lead_1')), '$.notes[*].body'),
  '["Call on Monday"]'::jsonb, 'a note sent twice is written once'
);
select is(public.team_delete_lead_note(tests.uid('note_1')), '{"ok": true}'::jsonb, 'and can go');
select is(public.team_withdraw_lead(tests.uid('lead_2')), '{"ok": true}'::jsonb, 'somebody asked not to be written to');
select is(
  jsonb_array_length(public.team_home() -> 'waiting'), 0, 'and waits for nobody any more'
);

select tests.as_team('ola');
select public.team_add_lead_note(tests.uid('note_2'), tests.uid('lead_1'), 'Another');
select is(public.team_delete_lead(tests.uid('lead_1')), '{"ok": true}'::jsonb, 'a sign-up is erased with a new code');
select is(public.team_lead(tests.uid('lead_1')), null, 'and gone');
select tests.as_postgres();
select is(
  (select count(*)::int from private.lead_notes) + (select count(*)::int from private.lead_work),
  0, 'with its notes'
);
select is(
  (select count(*)::int from private.team_log l
   where l.details::text ~* 'asha|bistro|example\.test|monday'),
  0, 'and the log never held any of it'
);

-- ---------------------------------------------------------------------------------------------
-- Restaurants
-- ---------------------------------------------------------------------------------------------

-- Counted here first, on top of the three of these tests: a seeded database has more.
reset role;
create temporary table expected_restaurants as
select jsonb_build_object(
  'all', 3 + count(*),
  'live', 2 + count(*) filter (where r.status = 'live' and r.deleted_at is null),
  'paused', count(*) filter (where r.status = 'paused' and r.deleted_at is null),
  'draft', 1 + count(*) filter (where r.status = 'draft' and r.deleted_at is null),
  'deleted', count(*) filter (where r.deleted_at is not null)
) as counts
from public.restaurants r
where r.id not in (tests.uid('rest_a'), tests.uid('rest_b'), tests.uid('rest_d'));
grant select on expected_restaurants to authenticated;

select tests.as_team('vic');
select is(
  public.team_restaurants() -> 'counts', (select counts from expected_restaurants),
  'every restaurant counts'
);
select is(
  public.team_restaurant(tests.uid('rest_a'))::text ~* 'example\.test', false,
  'a restaurant''s page shows nobody''s email'
);
select is(public.team_restaurant(tests.uid('rest_a')) ->> 'cents_per_point', '10', 'a dollar is ten points');

select tests.as_team('ola');
select is(
  jsonb_path_query_array(public.team_open_restaurant_contact(tests.uid('rest_a')), '$[*].email'),
  '["owner-a@example.test", "manager-a@example.test"]'::jsonb, 'an owner of the panel can write to them'
);
select is(public.team_set_points_rate(tests.uid('rest_a'), 20), '{"ok": true}'::jsonb, 'a point now costs 20 cents');
select is(public.team_restaurant(tests.uid('rest_a')) ->> 'cents_per_point', '20', 'and it shows');
select throws_ok(
  format('select public.team_set_points_rate(%L, -1)', tests.uid('rest_a')), '22023', null, 'never less than nothing'
);
select is(public.team_set_restaurant_paused(tests.uid('rest_a'), true), '{"ok": true}'::jsonb, 'closed for a while');
select is(public.team_restaurant(tests.uid('rest_a')) ->> 'status', 'paused', 'and it shows');
select is(
  public.team_set_restaurant_paused(tests.uid('rest_d'), false), '{"ok": false, "error": "not_open"}'::jsonb,
  'one that never opened is not opened from here'
);
select is(
  public.team_restore_restaurant(tests.uid('rest_a')), '{"ok": false, "error": "not_deleted"}'::jsonb,
  'one that is there needs no bringing back'
);
select tests.as_postgres();
select is(
  (select array_agg(a.action order by a.seq) from public.audit_log a
   where a.restaurant_id = tests.uid('rest_a') and a.details ->> 'by' = 'abar'),
  array['restaurant.points_rate_changed', 'restaurant.paused'], 'the restaurant''s own log says it was Abar'
);

select tests.authenticate_as('owner_d');
select public.delete_restaurant(tests.uid('rest_d'), 'Test Kitchen D');
select tests.as_team('ola');
select is(public.team_restaurant(tests.uid('rest_d')) ->> 'status', 'deleted', 'an owner deleted theirs');
select is(public.team_restore_restaurant(tests.uid('rest_d')), '{"ok": true}'::jsonb, 'and it comes back');
select is(
  (select jsonb_build_array(r ->> 'status', r ->> 'slug', r ->> 'members')
   from public.team_restaurant(tests.uid('rest_d')) r),
  '["draft", "test-d", "1"]'::jsonb, 'as it was, with its owner'
);

-- ---------------------------------------------------------------------------------------------
-- The team
-- ---------------------------------------------------------------------------------------------

select is(
  public.team_add_member('nobody@example.test', 'Nobody', 'viewer'), '{"ok": false, "error": "no_account"}'::jsonb,
  'the account comes first'
);
select is(
  public.team_add_member('used@example.test', 'Used', 'viewer'), '{"ok": false, "error": "used_account"}'::jsonb,
  'an account somebody already uses is not let in'
);
select is(
  public.team_add_member('unconfirmed@example.test', 'Un', 'viewer'), '{"ok": false, "error": "used_account"}'::jsonb,
  'nor one whose email nobody confirmed'
);
select is(
  public.team_add_member('vic@example.test', 'Vic', 'owner'), '{"ok": false, "error": "already_member"}'::jsonb,
  'nor somebody twice'
);
select is(public.team_add_member(' Fresh@example.test', 'Fresh', 'viewer'), '{"ok": true}'::jsonb, 'a new account is');
select is(public.team_add_member('gone@example.test', 'Gone', 'viewer'), '{"ok": true}'::jsonb, 'and somebody may come back');
select is(
  public.team_remove_member(tests.uid('ola')), '{"ok": false, "error": "yourself"}'::jsonb, 'nobody removes themselves'
);
select is(public.team_remove_member(tests.uid('vic')), '{"ok": true}'::jsonb, 'Vic leaves');
select is(
  jsonb_path_query_array(public.team_members(), '$[*].name'),
  '["Ola", "Fresh", "Gone"]'::jsonb, 'and is off the list'
);
select tests.as_team('vic');
select is(public.team_me() ->> 'state', 'none', 'and out at once');
select tests.as_postgres();
select is(
  (select count(*)::int from auth.sessions s where s.user_id = tests.uid('vic')), 0, 'signed out everywhere'
);

select tests.as_team('ola', '1 minute', 'session_ola_phone');
select public.team_start_session(false, 'Chrome on Android');
select is(
  public.team_end_session(tests.uid('session_ola')), '{"ok": true}'::jsonb, 'a device that was lost is signed out'
);
select tests.as_team('ola');
select is(public.team_me() ->> 'state', 'none', 'at once');

-- ---------------------------------------------------------------------------------------------
-- The log
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select throws_ok('update private.team_log set actor_name = ''x''', '42501', null, 'nobody changes the log');
select throws_ok('delete from private.team_log', '42501', null, 'or takes a line out');
select throws_ok('truncate private.team_log', '42501', null, 'or empties it');

select * from finish();
rollback;
