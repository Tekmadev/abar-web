-- Table, column and function privileges: what each client role may even attempt.
-- Row level security decides which rows; these grants decide which tables, columns and
-- functions. Both must hold (defense in depth).
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(33);

-- ---------------------------------------------------------------------------------------------
-- Every table has row level security on, and only the tables meant to have none lack policies
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null,
  'every table in public has row level security on'
);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  array['app_releases', 'chat_messages', 'chat_sessions', 'consent_wordings', 'lead_submission_attempts', 'legal_versions', 'menu_import_parts', 'merge_tickets', 'restaurant_leads'],
  'only the app releases, the AI logs, consent wordings, legal versions, merge tickets and the restaurant lead tables have no policies (no client access at all)'
);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and not coalesce('security_invoker=true' = any (c.reloptions), false)),
  null,
  'every view in public runs with the caller''s rights (security_invoker)'
);

-- ---------------------------------------------------------------------------------------------
-- anon: no table access except the public tag list
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(t.relname::text order by t.relname)
   from pg_class t join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public' and t.relkind in ('r', 'v')
     and has_table_privilege('anon', t.oid, 'select')),
  array['tags'],
  'anon can read only the tag list'
);

select is(
  (select array_agg(distinct t.relname::text order by t.relname::text)
   from pg_class t join pg_namespace n on n.oid = t.relnamespace
   cross join unnest(array['insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
   where n.nspname = 'public' and t.relkind in ('r', 'v')
     and has_table_privilege('anon', t.oid, p)),
  null,
  'anon cannot write to any table'
);

select is(
  (select array_agg(distinct c.relname::text order by c.relname::text)
   from pg_attribute a
   join pg_class c on c.oid = a.attrelid
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
     and c.relname <> 'tags'
     and has_column_privilege('anon', c.oid, a.attnum, 'select,insert,update')),
  null,
  'anon has no column privileges outside the tag list'
);

-- ---------------------------------------------------------------------------------------------
-- authenticated: every direct write there is. Anything new goes through a function, or is added
-- here with the code that needs it.
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(w order by w) from (
    select c.relname || ' ' || p || ' ' || string_agg(a.attname, ', ' order by a.attname) as w
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['insert', 'update']) p
    where n.nspname = 'public' and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', c.oid, a.attnum, p)
    group by c.relname, p
  ) writes),
  array[
    'availability_windows insert days, end_time, id, name, restaurant_id, start_time',
    'availability_windows update days, end_time, name, start_time',
    'guests update birthday_day, birthday_month, birthday_year, dietary_prefs, first_name, locale',
    'menu_items update photo_path',
    'menus update name',
    'restaurants update address_line1, city, cuisine, google_review_url, hours, logo_path, name, phone, postal_code, region, theme, timezone'
  ],
  'people signed in write to these columns and no others'
);

select is(
  (select array_agg(c.relname || ' ' || p order by c.relname, p)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join unnest(array['delete', 'truncate', 'references', 'trigger']) p
   where n.nspname = 'public' and c.relkind in ('r', 'v')
     and has_table_privilege('authenticated', c.oid, p)),
  array[
    'menu_items delete', 'menu_sections delete', 'menus delete', 'push_tokens delete',
    'recent_restaurants delete'
  ],
  'people signed in delete from these tables and no others'
);

select is(
  (select array_agg(p.tablename || ': ' || p.policyname order by p.tablename, p.policyname)
   from pg_policies p
   where p.schemaname = 'public' and p.cmd <> 'SELECT'
     and not exists (
       select 1 from pg_attribute a
       where a.attrelid = ('public.' || p.tablename)::regclass and a.attnum > 0
         and p.cmd in ('INSERT', 'UPDATE')
         and has_column_privilege('authenticated', a.attrelid, a.attnum, p.cmd)
     )
     and not (p.cmd = 'DELETE' and has_table_privilege('authenticated', 'public.' || p.tablename, 'delete'))),
  null,
  'no write policy is left for a write nobody may make'
);

select ok(not has_schema_privilege('anon', 'public', 'create'), 'anon cannot create objects in public');
select ok(
  not has_schema_privilege('authenticated', 'public', 'create'),
  'authenticated cannot create objects in public'
);

-- ---------------------------------------------------------------------------------------------
-- Functions: only the diner read functions, looking up a QR code, the latest app release and
-- unregistering a push token are callable without signing in
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')),
  array[
    'get_latest_app_release', 'get_published_menu', 'get_restaurant_profile', 'resolve_qr_code',
    'unregister_push_token'
  ],
  'anon can call only get_latest_app_release, get_published_menu, get_restaurant_profile, resolve_qr_code and unregister_push_token'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')),
  array[
    'add_bill', 'add_counter_code', 'add_staff', 'add_tables', 'answer_join_request',
    'ask_to_join_group', 'check_reward', 'claim_order_perks', 'claim_points_reward',
    'close_group_from_screen', 'close_group_order', 'complete_device_pairing', 'complete_sign_up',
    'create_menu', 'create_merge_ticket', 'create_restaurant', 'delete_menu_choice',
    'delete_my_account', 'delete_restaurant', 'edit_menu', 'ensure_guest', 'find_guest',
    'find_table_groups', 'get_account_deletion', 'get_automations', 'get_draft_menu', 'get_group_order', 'get_latest_app_release', 'get_managed_menus',
    'get_managed_restaurants', 'get_menu_import', 'get_menu_preview', 'get_my_account',
    'get_my_account_code', 'get_my_group_order', 'get_my_order', 'get_my_order_perks',
    'get_my_ordered_before', 'get_my_orders', 'get_my_points',
    'get_my_recent_restaurants', 'get_my_restaurants', 'get_my_rewards', 'get_opening',
    'get_orders_board', 'get_points_rewards', 'get_published_menu', 'get_redeem_screen',
    'get_restaurant_numbers', 'get_restaurant_profile', 'get_restaurant_settings', 'get_staff',
    'hand_over_group', 'join_group_order', 'leave_group_order', 'leave_orders_screen',
    'lock_group_order', 'lock_redeem', 'mark_dishes_reviewed', 'nudge_group', 'open_restaurant',
    'place_order', 'publish_menu', 'record_restaurant_open', 'redeem_merge_ticket', 'redeem_reward',
    'register_push_token', 'remove_group_line', 'remove_group_member', 'remove_staff',
    'remove_table', 'rename_table', 'resolve_qr_code', 'retry_menu_import', 'save_birthday_gift', 'save_group_line', 'save_halal',
    'save_menu_choice', 'save_menu_item', 'save_menu_section', 'save_my_email', 'save_ordering',
    'save_points_reward', 'save_welcome_gift', 'save_winback_gift', 'send_group_order',
    'set_dish_availability',
    'set_group_member_paid', 'set_group_ready', 'set_group_split', 'set_order_any_time',
    'set_order_status',
    'set_points_reward_active', 'set_reminders', 'set_restaurant_paused', 'set_staff_pin', 'sign_out_screen',
    'sort_menu', 'start_device_pairing', 'start_group_order', 'start_menu_import', 'take_down_menu',
    'team_add_lead_note', 'team_add_member', 'team_changes', 'team_delete_lead',
    'team_delete_lead_note', 'team_end_session', 'team_home', 'team_lead', 'team_leads', 'team_me',
    'team_members', 'team_open_lead_contact', 'team_open_restaurant_contact',
    'team_remove_member', 'team_restaurant', 'team_restaurants', 'team_restore_restaurant',
    'team_set_points_rate', 'team_set_restaurant_paused', 'team_start_session', 'team_update_lead',
    'team_withdraw_lead',
    'undo_bill', 'unlock_group_order', 'unlock_redeem', 'unregister_push_token', 'update_consent'
  ],
  'signed-in users (anonymous sessions included) can call exactly these public functions'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'execute')),
  array[
    'begin_menu_chat', 'begin_order_alert', 'begin_reward_reminders', 'fail_menu_import',
    'finish_menu_chat', 'finish_menu_import', 'finish_push_tickets', 'finish_reward_reminders',
    'forget_menu_import_files', 'get_due_push_tickets', 'get_published_menu', 'get_restaurant_profile', 'give_birthday_gifts', 'give_winback_gifts', 'hold_menu_import', 'lead_keep_alive',
    'lease_menu_import', 'mark_restaurant_lead_notified', 'menu_chat_upkeep',
    'old_menu_import_files', 'record_push_tickets', 'release_menu_import', 'save_menu_import_parts',
    'submit_restaurant_lead'
  ],
  'the service role can call the diner read functions and the restaurant lead, menu chat, menu import, notification and gift functions, never the ones that act for the signed-in caller'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'execute')
     and not has_function_privilege('authenticated', p.oid, 'execute')),
  array[
    'begin_menu_chat', 'begin_order_alert', 'begin_reward_reminders', 'fail_menu_import',
    'finish_menu_chat', 'finish_menu_import', 'finish_push_tickets', 'finish_reward_reminders',
    'forget_menu_import_files', 'get_due_push_tickets', 'give_birthday_gifts', 'give_winback_gifts', 'hold_menu_import', 'lead_keep_alive', 'lease_menu_import', 'mark_restaurant_lead_notified',
    'menu_chat_upkeep', 'old_menu_import_files', 'record_push_tickets', 'release_menu_import',
    'save_menu_import_parts', 'submit_restaurant_lead'
  ],
  'only the restaurant lead, menu chat, menu import, notification and gift functions are reserved for server code'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')),
  null,
  'anon cannot call any private helper'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.prosecdef
     and not exists (
       select 1 from unnest(p.proconfig) c where c like 'search_path=%'
     )),
  null,
  'every security-definer helper pins its search_path'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (
       select 1 from unnest(p.proconfig) c where c = 'search_path=""'
     )),
  null,
  'every security-definer function in public runs with an empty search_path'
);

-- ---------------------------------------------------------------------------------------------
-- Secrets and server-only columns have no client grant
-- ---------------------------------------------------------------------------------------------

select ok(
  not has_column_privilege('authenticated', 'public.staff', 'pin_hash', 'select'),
  'nobody signed in can read staff PIN hashes'
);
select ok(
  not has_column_privilege('authenticated', 'public.staff', 'pin_hash', 'update'),
  'nobody signed in can set a staff PIN hash directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.devices', 'device_token_hash', 'select'),
  'nobody signed in can read device token hashes'
);
select ok(
  not has_column_privilege('authenticated', 'public.printers', 'poll_secret_hash', 'select'),
  'nobody signed in can read printer secrets'
);
select ok(
  not has_column_privilege('authenticated', 'public.restaurants', 'status', 'update'),
  'restaurant status changes only through server functions'
);
select ok(
  not has_column_privilege('authenticated', 'public.guests', 'phone_e164', 'update'),
  'a guest''s phone number changes only through a new SMS verification'
);
select ok(
  not has_column_privilege('authenticated', 'public.guests', 'email', 'update'),
  'a guest''s email changes only through Supabase Auth and its confirmation link'
);
select ok(
  not has_column_privilege('authenticated', 'public.item_tags', 'confirmed_by', 'update'),
  'who confirmed a tag is set by the database, never the client'
);
select ok(
  not has_column_privilege('authenticated', 'public.menus', 'status', 'update'),
  'menus are published only through a server function'
);

-- ---------------------------------------------------------------------------------------------
-- Server-only tables: signed-in clients can read some of them but never write
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(distinct t::text order by t::text)
   from unnest(array[
     'guest_restaurants', 'consents', 'rewards', 'redemption_attempts', 'points_ledger',
     'referrals', 'orders', 'order_items', 'order_events', 'print_jobs', 'messages', 'ratings',
     'audit_log', 'tags', 'guests', 'legal_acceptances'
   ]) t
   cross join unnest(array['insert', 'delete', 'truncate']) p
   where has_table_privilege('authenticated', 'public.' || t, p)),
  null,
  'signed-in clients cannot insert or delete server-written rows'
);

select is(
  (select array_agg(distinct t::text order by t::text)
   from unnest(array['chat_sessions', 'chat_messages', 'consent_wordings', 'legal_versions', 'merge_tickets']) t
   cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
   where has_table_privilege('authenticated', 'public.' || t, p)),
  null,
  'signed-in clients have no access to the AI chat logs, consent wordings, legal versions or merge tickets'
);

select is(
  (select array_agg(p::text order by p::text)
   from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
   where has_table_privilege('service_role', 'public.consent_wordings', p)),
  array['select'],
  'server code can read consent wordings but never change them (new versions come from migrations)'
);

select is(
  (select array_agg(distinct t::text order by t::text)
   from unnest(array['restaurant_leads', 'lead_submission_attempts']) t
   cross join unnest(array['select', 'insert', 'update', 'delete']) p
   where has_table_privilege('authenticated', 'public.' || t, p)
      or has_any_column_privilege('authenticated', 'public.' || t, 'select,insert,update')),
  null,
  'signed-in clients have no access to restaurant leads or their rate-limit log'
);

select is(
  (select array_agg(distinct t::text order by t::text)
   from unnest(array[
     'consents', 'points_ledger', 'redemption_attempts', 'order_events', 'audit_log',
     'guest_restaurants', 'rewards', 'orders', 'order_items', 'messages', 'ratings', 'referrals',
     'legal_acceptances'
   ]) t
   where has_table_privilege('authenticated', 'public.' || t, 'update')),
  null,
  'signed-in clients cannot update ledgers, logs, rewards, orders or legal acceptances'
);

select ok(
  has_table_privilege('service_role', 'public.consents', 'insert'),
  'server code (service role) can record consent'
);

select * from finish();
rollback;
