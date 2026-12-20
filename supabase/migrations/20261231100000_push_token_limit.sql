-- W10: an account gets notifications on its ten most recently used phones.
--
-- register_push_token took any number, anonymous sessions included, and every order alert goes to
-- all of an account's phones. One account with thousands of made-up tokens would have made one
-- order send thousands of notifications.

create or replace function public.register_push_token(
  p_expo_push_token text,
  p_platform public.push_platform,
  -- Optional; the default lets the generated types leave it out.
  p_app_version text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_phones constant integer := 10;
  v_user_id uuid := private.require_user();
  v_app_version text := nullif(btrim(p_app_version), '');
begin
  if not private.is_expo_push_token(p_expo_push_token) then
    raise exception 'Malformed Expo push token'
      using errcode = '22023', hint = 'Send the token Expo returned, such as ExponentPushToken[...].';
  end if;
  if p_platform is null then
    raise exception 'Platform is required' using errcode = '22023';
  end if;
  if length(v_app_version) > 40 then
    raise exception 'App version is longer than 40 characters' using errcode = '22023';
  end if;

  -- A token belongs to one phone. When another account signs in on that phone, it moves.
  insert into public.push_tokens as t (user_id, expo_push_token, platform, app_version, last_seen_at)
  values (v_user_id, p_expo_push_token, p_platform, v_app_version, now())
  on conflict (expo_push_token) do update set
    user_id = excluded.user_id,
    platform = excluded.platform,
    app_version = excluded.app_version,
    disabled_at = null,
    last_seen_at = excluded.last_seen_at,
    updated_at = now();

  -- The phones used longest ago make room. This one always stays.
  delete from public.push_tokens t
  where t.user_id = v_user_id
    and t.id in (
      select o.id
      from public.push_tokens o
      where o.user_id = v_user_id
      order by (o.expo_push_token = p_expo_push_token) desc, o.last_seen_at desc, o.id
      offset c_phones
    );
end;
$$;
