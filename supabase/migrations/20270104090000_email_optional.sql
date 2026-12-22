-- The email is optional (Shajeed, 2026-12-22; docs/OPEN_QUESTIONS.md, Q131). Until now a guest
-- needed one for the welcome gift, for rewards for points and for group orders. See
-- docs/DATA_MODEL.md, "Sign-up and the welcome gift".
--
-- * A guest is signed up with a confirmed phone, a first name and the accepted terms.
-- * complete_sign_up: the email may be left out (null, or blank text: the generated types of an
--   argument without a default do not take null). Left out, it keeps the one already saved, as a
--   birthday does. App versions that still ask for one keep working.
-- * save_my_email: adds an email later, on the page that shows the gift. It is typed, so it is
--   unconfirmed, and the guests_email_rule trigger keeps a confirmed one.

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

create or replace function private.is_signed_up(p_guest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.legal_acceptances a where a.guest_id = p_guest_id)
$$;

comment on function private.is_signed_up(uuid) is
  'Whether a guest has finished signing up: they accepted the terms and the privacy notice at least once. The app''s first-name step (ensure_guest) makes a guest who has not. An email is not needed.';

-- The same rule as guests.email, checked before writing so the answer is a clear 22023.
create function private.typed_email(p_email text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(p_email)), '');
begin
  if length(v_email) > 254
    or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    or v_email ~ '[[:cntrl:]]'
  then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;
  return v_email;
end;
$$;

comment on function private.typed_email(text) is
  'An email somebody typed, trimmed and in lower case; null when it was left empty. 22023 when it is not an email address.';

revoke all on function private.typed_email(text) from public;

-- ---------------------------------------------------------------------------------------------
-- complete_sign_up
-- ---------------------------------------------------------------------------------------------

create or replace function public.complete_sign_up(
  p_first_name text,
  p_email text,
  p_terms_version text,
  p_privacy_version text,
  p_source text,
  p_birthday_month integer default null,
  p_birthday_day integer default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_phone text := private.confirmed_phone(v_user_id);
  v_first_name text := btrim(p_first_name);
  v_email text;
  v_guest_id uuid;
begin
  -- Compared as text, then cast: an unknown value is a 22023 error, not a cast failure.
  if p_source is null or p_source not in ('web_sign_up', 'app_sign_up') then
    raise exception 'Sign-up source % is not allowed', coalesce(p_source, 'null')
      using errcode = '22023', hint = 'Use web_sign_up or app_sign_up.';
  end if;

  if v_first_name is null
    or length(v_first_name) not between 1 and 60
    or v_first_name ~ '[[:cntrl:]]'
  then
    raise exception 'First name must be 1 to 60 characters'
      using errcode = '22023', hint = 'Use letters, spaces and punctuation, no line breaks.';
  end if;

  v_email := private.typed_email(p_email);

  if (p_birthday_month is null) <> (p_birthday_day is null) then
    raise exception 'A birthday needs both a month and a day' using errcode = '22023';
  end if;
  if p_birthday_month is not null and (
    p_birthday_month not between 1 and 12
    or p_birthday_day not between 1 and case
      when p_birthday_month = 2 then 29
      when p_birthday_month in (4, 6, 9, 11) then 30
      else 31
    end
  ) then
    raise exception 'That day is not in that month' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.legal_versions v where v.version = p_terms_version and v.document = 'terms'
  ) then
    raise exception 'Unknown terms version: %', coalesce(p_terms_version, 'null')
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.legal_versions v
    where v.version = p_privacy_version and v.document = 'privacy'
  ) then
    raise exception 'Unknown privacy notice version: %', coalesce(p_privacy_version, 'null')
      using errcode = '22023';
  end if;

  -- guests.user_id is unique, so two calls at once create one row; the second updates it.
  insert into public.guests (user_id, first_name, phone_e164, email, birthday_month, birthday_day)
  values (v_user_id, v_first_name, v_phone, v_email, p_birthday_month, p_birthday_day)
  on conflict (user_id) do update
    set first_name = excluded.first_name,
        -- An email or a birthday left out keeps the one already saved. (excluded.email has been
        -- through guests_email_rule, so it is Google's verified email when there is one.)
        email = coalesce(excluded.email, public.guests.email),
        birthday_month = coalesce(excluded.birthday_month, public.guests.birthday_month),
        birthday_day = case
          when excluded.birthday_month is null then public.guests.birthday_day
          else excluded.birthday_day
        end,
        birthday_year = case
          when excluded.birthday_month is null then public.guests.birthday_year
          else null
        end
  returning id into v_guest_id;

  insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
  values (v_guest_id, p_terms_version, p_privacy_version, p_source::public.legal_acceptance_source);

  return v_guest_id;
end;
$$;

comment on function public.complete_sign_up(text, text, text, text, text, integer, integer) is
  'Saves the caller''s sign-up details (first name, optional email, optional birthday month and day) and records the terms and privacy notice versions they accepted. An email or birthday left out keeps the one already saved. Creates the guest from the confirmed phone number when there is none; an existing guest is updated. Needs a non-anonymous account with a confirmed phone. Sources: web_sign_up, app_sign_up.';

-- ---------------------------------------------------------------------------------------------
-- save_my_email
-- ---------------------------------------------------------------------------------------------

create function public.save_my_email(p_email text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(false);
  v_email text := private.typed_email(p_email);
  v_guest_id uuid;
begin
  if v_email is null then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;

  select g.id into v_guest_id from public.guests g where g.user_id = v_user_id;
  if v_guest_id is null or not private.is_signed_up(v_guest_id) then
    raise exception 'Sign-up is not finished'
      using errcode = '42501', hint = 'Call complete_sign_up first: it records the accepted terms.';
  end if;

  update public.guests g set email = v_email where g.id = v_guest_id;
end;
$$;

comment on function public.save_my_email(text) is
  'Adds a typed email to the caller''s guest profile, unconfirmed, once they have signed up. It replaces another unconfirmed one and never a confirmed one (guests_email_rule). To change a confirmed email, use Supabase Auth''s updateUser and its link.';

revoke all on function public.save_my_email(text) from public, anon, authenticated, service_role;
grant execute on function public.save_my_email(text) to authenticated;
