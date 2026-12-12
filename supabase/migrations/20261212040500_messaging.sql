-- W1: push tokens, automations, the message outbox, ratings, AI chat logs and the audit log
-- (build plan section 7.5).

-- ---------------------------------------------------------------------------------------------
-- push_tokens
-- ---------------------------------------------------------------------------------------------

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  expo_push_token text not null unique
    check (expo_push_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$'),
  platform public.push_platform not null,
  app_version text check (length(app_version) <= 40),
  last_seen_at timestamptz not null default now(),
  -- Set when Expo reports DeviceNotRegistered.
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id) where disabled_at is null;

create trigger push_tokens_set_updated_at
  before update on public.push_tokens
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- automations and the messages outbox
-- ---------------------------------------------------------------------------------------------

create table public.automations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.automation_kind not null,
  enabled boolean not null default false,
  -- Delay days, offer id, template overrides. Validated by AutomationConfig.
  config jsonb not null default '{}' check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, kind),
  unique (id, restaurant_id)
);

create trigger automations_set_updated_at
  before update on public.automations
  for each row execute function private.set_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  automation_id uuid,
  channel_planned public.message_route not null default 'push_then_sms',
  channel_used public.message_channel,
  template_key text not null check (template_key ~ '^[a-zA-Z0-9_.]{1,80}$'),
  -- Template variables only. Never phone numbers.
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  status public.message_status not null default 'scheduled',
  suppression_reason public.suppression_reason,
  provider_message_id text check (length(provider_message_id) <= 100),
  scheduled_for timestamptz not null default now(),
  sent_at timestamptz,
  error text check (length(error) <= 500),
  -- Makes enqueueing idempotent: the same message is never queued twice.
  dedupe_key text not null unique check (length(dedupe_key) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (automation_id, restaurant_id)
    references public.automations (id, restaurant_id) on delete set null (automation_id),
  constraint messages_suppressed_has_reason
    check ((status = 'suppressed') = (suppression_reason is not null))
);

create index messages_due_idx on public.messages (scheduled_for) where status = 'scheduled';
create index messages_guest_idx on public.messages (guest_id, restaurant_id, created_at desc);
create index messages_restaurant_idx on public.messages (restaurant_id, created_at desc);
create index messages_automation_idx on public.messages (automation_id);

create trigger messages_set_updated_at
  before update on public.messages
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- ratings
-- ---------------------------------------------------------------------------------------------

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete set null,
  order_id uuid unique,
  stars smallint not null check (stars between 1 and 5),
  comment text check (length(comment) <= 1000),
  -- "Tell the manager privately" (1 to 3 stars).
  private_feedback text check (length(private_feedback) <= 2000),
  clicked_public_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete set null (order_id)
);

create index ratings_restaurant_idx on public.ratings (restaurant_id, created_at desc);
create index ratings_guest_idx on public.ratings (guest_id);

create trigger ratings_set_updated_at
  before update on public.ratings
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- AI menu chat logs (kept 90 days; the purge job arrives with the chat in phase W5)
-- ---------------------------------------------------------------------------------------------

create table public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  message_count integer not null default 0 check (message_count >= 0),
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index chat_sessions_restaurant_idx on public.chat_sessions (restaurant_id, created_at desc);
create index chat_sessions_user_idx on public.chat_sessions (user_id, created_at desc);
create index chat_sessions_guest_idx on public.chat_sessions (guest_id);
create index chat_sessions_created_idx on public.chat_sessions (created_at);

create trigger chat_sessions_set_updated_at
  before update on public.chat_sessions
  for each row execute function private.set_updated_at();

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions (id) on delete cascade,
  role public.chat_role not null,
  -- No phone numbers in the log body (the chat function strips them before saving).
  content text not null check (length(content) <= 8000),
  item_ids uuid[] not null default '{}',
  topic public.chat_topic,
  model text check (length(model) <= 80),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  created_at timestamptz not null default clock_timestamp()
);

create index chat_messages_session_idx on public.chat_messages (session_id, created_at);
create index chat_messages_created_idx on public.chat_messages (created_at);

-- ---------------------------------------------------------------------------------------------
-- audit_log (append-only)
-- ---------------------------------------------------------------------------------------------

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- Plain ids, so the log survives deleted accounts, staff and devices.
  actor_user_id uuid,
  actor_staff_id uuid,
  actor_device_id uuid,
  -- area.verb, for example offer.update or menu.publish.
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_table text check (target_table ~ '^[a-z_]+$'),
  target_id uuid,
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default clock_timestamp()
);

create index audit_log_restaurant_idx on public.audit_log (restaurant_id, seq desc);

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function private.prevent_change();

-- Records an action. Staff and device actors come from transaction settings set by the
-- functions that act for them.
create function private.audit(
  p_restaurant_id uuid,
  p_action text,
  p_target_table text default null,
  p_target_id uuid default null,
  p_details jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A restaurant being deleted takes its log with it; there is nothing to record.
  if not exists (select 1 from public.restaurants where id = p_restaurant_id) then
    return;
  end if;
  insert into public.audit_log (
    restaurant_id, actor_user_id, actor_staff_id, actor_device_id, action, target_table,
    target_id, details
  ) values (
    p_restaurant_id, (select auth.uid()), private.setting_uuid('abar.actor_staff_id'),
    private.setting_uuid('abar.actor_device_id'), p_action, p_target_table, p_target_id,
    coalesce(p_details, '{}')
  );
end;
$$;

-- Offer changes are audited (section 7.5: "change offer").
create function private.audit_offer_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.offers := case when tg_op = 'DELETE' then old else new end;
  v_changed text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), '{}') into v_changed
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at');
    if cardinality(v_changed) = 0 then
      return null;
    end if;
  end if;
  perform private.audit(
    v_row.restaurant_id,
    'offer.' || lower(tg_op),
    'offers',
    v_row.id,
    case
      when tg_op = 'UPDATE' then jsonb_build_object('changed', to_jsonb(v_changed))
      else jsonb_build_object('title', v_row.title, 'kind', v_row.kind)
    end
  );
  return null;
end;
$$;

create trigger offers_audit
  after insert or update or delete on public.offers
  for each row execute function private.audit_offer_change();

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------

alter table public.push_tokens enable row level security;
alter table public.automations enable row level security;
alter table public.messages enable row level security;
alter table public.ratings enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_log enable row level security;

-- push_tokens: a user sees and removes their own devices. Registering a token is a function in
-- the app phases (a token can move between accounts on one phone).
grant select, delete on public.push_tokens to authenticated;

create policy "users read their own push tokens"
  on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "users remove their own push tokens"
  on public.push_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- automations: members turn automations on and off and edit their settings.
grant select on public.automations to authenticated;
grant insert (restaurant_id, kind, enabled, config) on public.automations to authenticated;
grant update (enabled, config) on public.automations to authenticated;

create policy "members read automations"
  on public.automations for select to authenticated
  using ((select private.is_member(restaurant_id)));
create policy "members add automations"
  on public.automations for insert to authenticated
  with check ((select private.is_member(restaurant_id)));
create policy "members update automations"
  on public.automations for update to authenticated
  using ((select private.is_member(restaurant_id)))
  with check ((select private.is_member(restaurant_id)));

-- messages: members read their restaurant's outbox; only the jobs worker writes.
grant select on public.messages to authenticated;

create policy "members read their restaurant's messages"
  on public.messages for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- ratings: the guest and the restaurant's members read them; leaving a rating is a function
-- (phase W8).
grant select on public.ratings to authenticated;

create policy "guests read their own ratings"
  on public.ratings for select to authenticated
  using ((select private.is_guest(guest_id)));
create policy "members read their restaurant's ratings"
  on public.ratings for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- chat_sessions and chat_messages: no client access. The chat function and quality review use
-- the service role.

-- audit_log: members read their restaurant's log; only server code writes.
grant select on public.audit_log to authenticated;

create policy "members read their restaurant's audit log"
  on public.audit_log for select to authenticated
  using ((select private.is_member(restaurant_id)));

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.audit(uuid, text, text, uuid, jsonb) from public;
revoke all on function private.audit_offer_change() from public;

grant execute on function private.audit(uuid, text, text, uuid, jsonb) to service_role;
