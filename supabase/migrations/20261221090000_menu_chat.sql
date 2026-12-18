-- The menu chat (W5b): a diner asks about a restaurant's menu and the `menu-chat` Edge Function
-- answers with Claude. The function is the only caller of what is here (service role):
--
-- * begin_menu_chat() checks the restaurant and the limits, keeps the question and returns the
--   conversation so far. The history always comes from here, never from the diner's device.
-- * finish_menu_chat() keeps the answer, what it was about and what it cost.
-- * menu_chat_upkeep(), once a day, deletes conversations after 90 days and adds up the cost.
--
-- Nothing that identifies a diner goes into a log or to Claude: phone numbers and email addresses
-- typed into a question are taken out first, and an address is only ever kept as a hash whose key
-- is thrown away within two days.

-- ---------------------------------------------------------------------------------------------
-- What an answer turned out to be, and what it cost
-- ---------------------------------------------------------------------------------------------

-- answered: dishes, the menu's own tags for them, or Claude's words where those passed the checks.
-- ask_server: the menu cannot say, so the diner was sent to their server. off_topic: not about the
-- menu. refused: Claude declined.
create type public.chat_outcome as enum ('answered', 'ask_server', 'off_topic', 'refused');

alter table public.chat_messages
  add column answer_to uuid unique references public.chat_messages (id) on delete cascade,
  add column outcome public.chat_outcome,
  -- Why Claude's words were left out (supabase/functions/menu-chat/answer.ts).
  add column stopped_by text check (stopped_by ~ '^[a-z_]{1,40}$'),
  add column cache_read_tokens integer check (cache_read_tokens >= 0),
  add column cache_write_tokens integer check (cache_write_tokens >= 0),
  add column duration_ms integer check (duration_ms >= 0);

comment on column public.chat_messages.input_tokens is
  'Tokens read at the full price. Those from the prompt cache are in cache_read_tokens and cache_write_tokens.';
comment on column public.chat_messages.content is
  'What was asked or answered, without phone numbers or email addresses. Empty when the diner saw a fixed text (outcome); for a dietary question, which tags were looked up and what was shown.';
comment on column public.chat_sessions.message_count is 'How many questions the diner asked in it.';

-- ---------------------------------------------------------------------------------------------
-- Counting questions, without keeping who asked them
-- ---------------------------------------------------------------------------------------------

-- The key that hashes addresses that day. Deleted with the next day's upkeep, after which the
-- hashes made with it can never be matched to an address again.
create table private.chat_address_keys (
  day date primary key,
  key bytea not null default extensions.gen_random_bytes(32)
);

-- One row per question from someone without an account, for a day.
create table private.chat_address_questions (
  id bigint generated always as identity primary key,
  address_hash bytea not null check (length(address_hash) = 32),
  asked_at timestamptz not null default now()
);

create index chat_address_questions_idx
  on private.chat_address_questions (address_hash, asked_at desc);

create table private.chat_restaurant_days (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  day date not null,
  questions integer not null default 0 check (questions >= 0),
  primary key (restaurant_id, day)
);

revoke all on private.chat_address_keys from public, anon, authenticated, service_role;
revoke all on private.chat_address_questions from public, anon, authenticated, service_role;
revoke all on private.chat_restaurant_days from public, anon, authenticated, service_role;

-- A person's network, hashed with the day's key: the whole address for IPv4, its /64 for IPv6,
-- where one phone has many. An address nobody could read counts per restaurant.
create function private.chat_address_hash(p_address text, p_restaurant_id uuid)
returns bytea
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_key bytea;
  v_address inet;
  v_network text;
begin
  begin
    v_address := host(btrim(p_address)::inet)::inet;
  exception when others then
    v_address := null;
  end;
  v_network := case
    when v_address is null then 'unknown:' || p_restaurant_id
    when family(v_address) = 6 then text(network(set_masklen(v_address, 64)))
    else host(v_address)
  end;
  insert into private.chat_address_keys (day) values (v_day) on conflict (day) do nothing;
  select k.key into v_key from private.chat_address_keys k where k.day = v_day;
  return extensions.hmac(convert_to(v_network, 'UTF8'), v_key, 'sha256');
end;
$$;

-- A question or an answer without phone numbers (7 digits or more) and email addresses.
create function private.without_contact_details(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(p_text, '[^\s@]+@[^\s@]+\.[^\s@]+', '[email]', 'g'),
    '\+?\(?\d(?:[\s().-]*\d){6,}', '[number]', 'g'
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- begin_menu_chat
-- ---------------------------------------------------------------------------------------------

create function public.begin_menu_chat(
  p_slug text,
  p_user_id uuid,
  p_address text,
  p_session_id uuid,
  p_question text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- The same numbers as packages/shared/src/constants.ts (schema-sync.test.ts).
  c_session_questions constant int := 20;
  c_daily_questions constant int := 60;
  c_address_questions_10_minutes constant int := 40;
  c_address_questions_per_day constant int := 400;
  c_restaurant_questions_per_day constant int := 2000;
  c_question_length constant int := 500;
  v_question text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  v_restaurant_id uuid;
  v_guest public.guests;
  v_session public.chat_sessions;
  v_address_hash bytea;
  v_question_id uuid;
  v_today int;
begin
  if length(v_question) not between 1 and c_question_length then
    raise exception 'p_question must have 1 to % characters', c_question_length
      using errcode = '22023';
  end if;
  v_question := private.without_contact_details(v_question);

  select r.id into v_restaurant_id
  from public.restaurants r
  where r.slug = p_slug and r.status = 'live';
  if v_restaurant_id is null or not private.has_feature(v_restaurant_id, 'ai_menu_chat') then
    return jsonb_build_object('ok', false, 'error', 'unavailable');
  end if;
  if p_user_id is not null then
    select g.* into v_guest from public.guests g where g.user_id = p_user_id;
  end if;

  -- 60 questions a day for an account, one question at a time.
  if p_user_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('menu_chat:' || p_user_id, 0));
    if (
      select count(*)
      from public.chat_messages m
      join public.chat_sessions s on s.id = m.session_id
      where s.user_id = p_user_id and m.role = 'user' and m.created_at > now() - interval '24 hours'
    ) >= c_daily_questions then
      return jsonb_build_object('ok', false, 'error', 'daily_limit');
    end if;
  end if;

  -- Anyone can ask without an account, and a new anonymous session is cheap, so those questions
  -- are counted by address. Guests at one restaurant often share its Wi-Fi, hence the room.
  if v_guest.id is null then
    v_address_hash := private.chat_address_hash(p_address, v_restaurant_id);
    perform pg_advisory_xact_lock(
      hashtextextended('menu_chat:' || encode(v_address_hash, 'hex'), 0)
    );
    if (
      select count(*) filter (where q.asked_at > now() - interval '10 minutes')
          >= c_address_questions_10_minutes
        or count(*) >= c_address_questions_per_day
      from private.chat_address_questions q
      where q.address_hash = v_address_hash and q.asked_at > now() - interval '24 hours'
    ) then
      return jsonb_build_object('ok', false, 'error', 'too_many_questions');
    end if;
  end if;

  -- The conversation goes on if it is this diner's, at this restaurant, and less than a day old.
  -- One begun without an account belongs to whoever holds its id, also once they have signed in.
  if p_session_id is not null then
    select s.* into v_session
    from public.chat_sessions s
    where s.id = p_session_id and s.restaurant_id = v_restaurant_id
      and (s.user_id is null or s.user_id = p_user_id)
      and s.last_message_at > now() - interval '24 hours'
    for update;
    if v_session.id is not null and v_session.message_count >= c_session_questions then
      return jsonb_build_object('ok', false, 'error', 'session_full');
    end if;
  end if;

  -- What one restaurant's chat can cost in a day, whoever asks.
  insert into private.chat_restaurant_days as d (restaurant_id, day, questions)
  values (v_restaurant_id, (now() at time zone 'utc')::date, 1)
  on conflict (restaurant_id, day) do update set questions = d.questions + 1
    where d.questions < c_restaurant_questions_per_day
  returning d.questions into v_today;
  if v_today is null then
    return jsonb_build_object('ok', false, 'error', 'too_many_questions');
  end if;

  if v_address_hash is not null then
    insert into private.chat_address_questions (address_hash) values (v_address_hash);
  end if;

  if v_session.id is null then
    insert into public.chat_sessions (restaurant_id, user_id, guest_id, message_count, last_message_at)
    values (v_restaurant_id, p_user_id, null, 1, now())
    returning * into v_session;
  else
    update public.chat_sessions s
    set user_id = coalesce(s.user_id, p_user_id), message_count = s.message_count + 1,
      last_message_at = now()
    where s.id = v_session.id
    returning * into v_session;
  end if;
  -- A conversation is linked to a guest only where they have joined the restaurant, as orders are.
  if v_session.guest_id is null and exists (
    select 1 from public.guest_restaurants gr
    where gr.guest_id = v_guest.id and gr.restaurant_id = v_restaurant_id
  ) then
    update public.chat_sessions s set guest_id = v_guest.id where s.id = v_session.id;
  end if;

  insert into public.chat_messages (session_id, role, content)
  values (v_session.id, 'user', v_question)
  returning id into v_question_id;

  return jsonb_build_object(
    'ok', true,
    'session_id', v_session.id,
    'question_id', v_question_id,
    'question', v_question,
    'questions_left', c_session_questions - v_session.message_count,
    'dietary_prefs', to_jsonb(coalesce(v_guest.dietary_prefs, '{}'::text[])),
    -- Everything asked before in this conversation, answered or not: an allergy mentioned in the
    -- first question still counts in the last one.
    'earlier_questions', coalesce((
      select jsonb_agg(m.content order by m.created_at)
      from public.chat_messages m
      where m.session_id = v_session.id and m.role = 'user' and m.id <> v_question_id
    ), '[]'::jsonb),
    -- The last 6 questions that were answered, oldest first.
    'history', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'question', h.question, 'answer', h.answer, 'outcome', h.outcome,
          'item_ids', to_jsonb(h.item_ids)
        ) order by h.created_at
      )
      from (
        select q.content as question, a.content as answer, a.outcome, a.item_ids, q.created_at
        from public.chat_messages a
        join public.chat_messages q on q.id = a.answer_to
        where a.session_id = v_session.id
        order by q.created_at desc
        limit 6
      ) h
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.begin_menu_chat(text, uuid, text, uuid, text) is
  'Service role only (the menu-chat Edge Function). Checks the restaurant and the limits (20 questions a conversation, 60 a day per account, by address without one), keeps the question without contact details, and returns the conversation so far.';

-- ---------------------------------------------------------------------------------------------
-- finish_menu_chat
-- ---------------------------------------------------------------------------------------------

create function public.finish_menu_chat(
  p_question_id uuid,
  p_outcome public.chat_outcome,
  p_topic public.chat_topic,
  p_answer text,
  p_item_ids uuid[],
  p_stopped_by text,
  p_model text,
  p_input_tokens int,
  p_cache_read_tokens int,
  p_cache_write_tokens int,
  p_output_tokens int,
  p_duration_ms int
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  select m.session_id into v_session_id
  from public.chat_messages m
  where m.id = p_question_id and m.role = 'user';
  if v_session_id is null then
    raise exception 'p_question_id is not a question' using errcode = '22023';
  end if;
  insert into public.chat_messages (
    session_id, role, answer_to, outcome, topic, content, item_ids, stopped_by, model, input_tokens,
    cache_read_tokens, cache_write_tokens, output_tokens, duration_ms
  ) values (
    v_session_id, 'assistant', p_question_id, p_outcome, p_topic,
    case when p_outcome = 'answered' then private.without_contact_details(coalesce(p_answer, '')) else '' end,
    coalesce(p_item_ids, '{}'), p_stopped_by, p_model, p_input_tokens, p_cache_read_tokens,
    p_cache_write_tokens, p_output_tokens, p_duration_ms
  )
  on conflict (answer_to) do nothing;
end;
$$;

comment on function public.finish_menu_chat(uuid, public.chat_outcome, public.chat_topic, text, uuid[], text, text, int, int, int, int, int) is
  'Service role only (the menu-chat Edge Function). Keeps the answer to a question, once, with what it was about and the tokens it used.';

-- ---------------------------------------------------------------------------------------------
-- menu_chat_upkeep
-- ---------------------------------------------------------------------------------------------

create function public.menu_chat_upkeep()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_kept_days constant int := 90;
  v_today date := (now() at time zone 'utc')::date;
  v_deleted int;
begin
  -- A conversation ends within days of its first question, so its age is the first one's.
  delete from public.chat_sessions s where s.created_at < now() - make_interval(days => c_kept_days);
  get diagnostics v_deleted = row_count;
  delete from private.chat_address_questions q where q.asked_at < now() - interval '24 hours';
  delete from private.chat_address_keys k where k.day < v_today;
  delete from private.chat_restaurant_days d where d.day < v_today - 7;

  return jsonb_build_object(
    'conversations_deleted', v_deleted,
    -- The last 24 hours, per model, to work out what a question costs.
    'usage', coalesce((
      select jsonb_agg(to_jsonb(u) order by u.model)
      from (
        select m.model, count(*)::int as answers,
          count(*) filter (where m.stopped_by is not null)::int as stopped,
          coalesce(sum(m.input_tokens), 0)::bigint as input_tokens,
          coalesce(sum(m.cache_read_tokens), 0)::bigint as cache_read_tokens,
          coalesce(sum(m.cache_write_tokens), 0)::bigint as cache_write_tokens,
          coalesce(sum(m.output_tokens), 0)::bigint as output_tokens
        from public.chat_messages m
        where m.role = 'assistant' and m.model is not null
          and m.created_at > now() - interval '24 hours'
        group by m.model
      ) u
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.menu_chat_upkeep() is
  'Service role only (the daily job). Deletes chats after 90 days and what the limits no longer need, and returns the last day''s token use.';

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------

revoke all on function private.chat_address_hash(text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.without_contact_details(text) from public, anon, authenticated, service_role;
revoke all on function public.begin_menu_chat(text, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.finish_menu_chat(uuid, public.chat_outcome, public.chat_topic, text, uuid[], text, text, int, int, int, int, int)
  from public, anon, authenticated, service_role;
revoke all on function public.menu_chat_upkeep() from public, anon, authenticated, service_role;

grant execute on function public.begin_menu_chat(text, uuid, text, uuid, text) to service_role;
grant execute on function public.finish_menu_chat(uuid, public.chat_outcome, public.chat_topic, text, uuid[], text, text, int, int, int, int, int)
  to service_role;
grant execute on function public.menu_chat_upkeep() to service_role;
