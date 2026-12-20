-- An account keeps its ten most recently used phones for notifications.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(6);

-- Guest H has a phone of their own already, which nobody else's phones may push out.
create temporary table before_h as
  select count(*)::int as phones from public.push_tokens where user_id = tests.uid('guest_h');
delete from public.push_tokens where user_id = tests.uid('guest_g');
insert into public.push_tokens (user_id, expo_push_token, platform, last_seen_at)
select tests.uid('guest_g'), 'ExponentPushToken[guest-g-phone-' || n || ']', 'ios',
  now() - make_interval(days => 20 - n)
from generate_series(1, 9) n;

select tests.authenticate_as('guest_g');
select lives_ok(
  $$select public.register_push_token('ExponentPushToken[guest-g-phone-10]', 'android', '0.7.0')$$,
  'a tenth phone is added'
);
select is(tests.visible('push_tokens'), 10, 'beside the nine others');

select public.register_push_token('ExponentPushToken[guest-g-phone-11]', 'ios', '0.7.0');
select is(tests.visible('push_tokens'), 10, 'an eleventh keeps it at ten');
select is(
  (select array_agg(expo_push_token order by last_seen_at) from public.push_tokens
   where expo_push_token in (
     'ExponentPushToken[guest-g-phone-1]', 'ExponentPushToken[guest-g-phone-2]',
     'ExponentPushToken[guest-g-phone-11]'
   )),
  array['ExponentPushToken[guest-g-phone-2]', 'ExponentPushToken[guest-g-phone-11]'],
  'the phone used longest ago made room'
);

select public.register_push_token('ExponentPushToken[guest-g-phone-2]', 'ios', '0.7.1');
select is(tests.visible('push_tokens'), 10, 'opening the app again on one of them takes none away');

select tests.as_postgres();
select is(
  (select count(*)::int from public.push_tokens where user_id = tests.uid('guest_h')),
  (select phones from before_h), 'another guest''s phones stay'
);

select * from finish();
rollback;
