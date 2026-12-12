-- Restaurant leads from the opening-soon form: no client can touch them, server code only
-- through the three functions, the rate limits, duplicate handling and checks of
-- submit_restaurant_lead() (including the versions of the terms and privacy notice a lead
-- accepted), and the daily keep-alive count.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(102);

-- A stable fake IP hash (the form stores HMAC-SHA256 of the address, never the address).
create function tests.ip(p_name text)
returns text
language sql
immutable
as $$ select encode(extensions.digest('ip:' || p_name, 'sha256'), 'hex') $$;

-- A valid submission; each test changes only what it is about.
create function tests.submit_lead(
  p_email text,
  p_ip_hmac text default null,
  p_restaurant_name text default 'Test Bistro',
  p_phone text default null,
  p_locale text default 'en',
  p_source_path text default '/opening-soon',
  p_invite_wording_hash text default repeat('a', 64),
  p_news_opt_in boolean default false,
  p_news_wording_version text default null,
  p_news_wording_hash text default null,
  p_terms_version text default 'terms-2026-12',
  p_privacy_version text default 'privacy-2026-12',
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_utm_term text default null,
  p_utm_content text default null,
  p_referrer_host text default null,
  p_device_class text default null,
  p_browser_language text default null
)
returns text
language sql
as $$
  select outcome from public.submit_restaurant_lead(
    p_restaurant_name => p_restaurant_name,
    p_contact_name => 'Asha Test',
    p_email => p_email,
    p_locale => p_locale,
    p_source_path => p_source_path,
    p_invite_wording_version => 'invite-v2',
    p_invite_wording_hash => p_invite_wording_hash,
    p_terms_version => p_terms_version,
    p_privacy_version => p_privacy_version,
    p_news_opt_in => p_news_opt_in,
    p_news_wording_version => p_news_wording_version,
    p_news_wording_hash => p_news_wording_hash,
    p_phone => p_phone,
    p_ip_hmac => p_ip_hmac,
    p_utm_source => p_utm_source,
    p_utm_medium => p_utm_medium,
    p_utm_campaign => p_utm_campaign,
    p_utm_term => p_utm_term,
    p_utm_content => p_utm_content,
    p_referrer_host => p_referrer_host,
    p_device_class => p_device_class,
    p_browser_language => p_browser_language
  )
$$;

-- p_count submissions in a row from one IP, each with a new email; returns their outcomes.
create function tests.submit_leads(p_prefix text, p_ip_hmac text, p_count int)
returns text[]
language plpgsql
as $$
declare
  v_outcomes text[] := '{}';
begin
  for i in 1 .. p_count loop
    v_outcomes := v_outcomes || tests.submit_lead(p_prefix || i || '@example.com', p_ip_hmac);
  end loop;
  return v_outcomes;
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Clients: no access at all
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(t || ' ' || p || ' by ' || r order by t, p, r)
   from unnest(array['restaurant_leads', 'lead_submission_attempts']) t
   cross join unnest(array['anon', 'authenticated']) r
   cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
   where has_table_privilege(r, 'public.' || t, p)),
  null,
  'anon and signed-in clients have no privilege on the lead tables'
);
select is(
  (select array_agg(t || ' by ' || r order by t, r)
   from unnest(array['restaurant_leads', 'lead_submission_attempts']) t
   cross join unnest(array['anon', 'authenticated']) r
   where has_any_column_privilege(r, 'public.' || t, 'select, insert, update, references')),
  null,
  'nor any column privilege'
);
select is(
  (select array_agg(p.proname::text || ' by ' || r order by p.proname, r)
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   cross join unnest(array['anon', 'authenticated']) r
   where n.nspname = 'public'
     and p.proname in ('submit_restaurant_lead', 'mark_restaurant_lead_notified', 'lead_keep_alive')
     and has_function_privilege(r, p.oid, 'execute')),
  null,
  'anon and signed-in clients cannot call the lead functions'
);

select tests.as_anon();
select throws_ok(
  $$select count(*) from public.restaurant_leads$$,
  '42501', null, 'anon cannot read leads'
);
select throws_ok(
  $$insert into public.restaurant_leads (restaurant_name, contact_name, email, source_path,
    invite_wording_version, invite_wording_hash, terms_version, privacy_version)
    values ('Test Bistro', 'Asha Test', 'anon@example.com', '/opening-soon', 'invite-v2',
      repeat('a', 64), 'terms-2026-12', 'privacy-2026-12')$$,
  '42501', null, 'anon cannot insert a lead directly'
);
select throws_ok(
  $$select count(*) from public.lead_submission_attempts$$,
  '42501', null, 'anon cannot read submission attempts'
);
select throws_ok(
  $$insert into public.lead_submission_attempts (ip_hmac) values (repeat('1', 64))$$,
  '42501', null, 'anon cannot record an attempt'
);
select throws_ok(
  $$select tests.submit_lead('anon@example.com')$$,
  '42501', null, 'anon cannot call submit_restaurant_lead'
);
select throws_ok(
  $$select public.mark_restaurant_lead_notified(gen_random_uuid())$$,
  '42501', null, 'anon cannot call mark_restaurant_lead_notified'
);
select throws_ok(
  $$select public.lead_keep_alive()$$,
  '42501', null, 'anon cannot call lead_keep_alive'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$select count(*) from public.restaurant_leads$$,
  '42501', null, 'a signed-in owner cannot read leads'
);
select throws_ok(
  $$insert into public.restaurant_leads (restaurant_name, contact_name, email, source_path,
    invite_wording_version, invite_wording_hash, terms_version, privacy_version)
    values ('Test Bistro', 'Asha Test', 'owner@example.com', '/opening-soon', 'invite-v2',
      repeat('a', 64), 'terms-2026-12', 'privacy-2026-12')$$,
  '42501', null, 'a signed-in owner cannot insert a lead directly'
);
select throws_ok(
  $$select count(*) from public.lead_submission_attempts$$,
  '42501', null, 'a signed-in owner cannot read submission attempts'
);
select throws_ok(
  $$insert into public.lead_submission_attempts (ip_hmac) values (repeat('1', 64))$$,
  '42501', null, 'a signed-in owner cannot record an attempt'
);
select throws_ok(
  $$select tests.submit_lead('owner@example.com')$$,
  '42501', null, 'a signed-in owner cannot call submit_restaurant_lead'
);
select throws_ok(
  $$select public.mark_restaurant_lead_notified(gen_random_uuid())$$,
  '42501', null, 'a signed-in owner cannot call mark_restaurant_lead_notified'
);
select throws_ok(
  $$select public.lead_keep_alive()$$,
  '42501', null, 'a signed-in owner cannot call lead_keep_alive'
);

-- ---------------------------------------------------------------------------------------------
-- Server code: only what the three functions need
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
select ok(
  has_function_privilege('service_role',
    'public.submit_restaurant_lead(text, text, text, text, text, text, text, text, text, boolean, text, text, text, text, text, text, text, text, text, text, text, text, text)',
    'execute')
  and has_function_privilege('service_role', 'public.mark_restaurant_lead_notified(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.lead_keep_alive()', 'execute'),
  'server code (service role) can call the three lead functions'
);
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('submit_restaurant_lead', 'mark_restaurant_lead_notified', 'lead_keep_alive')
     and (p.prosecdef or not coalesce('search_path=""' = any (p.proconfig), false))),
  null,
  'the lead functions run with the caller''s rights and an empty search_path'
);
select is(
  pg_get_function_result('public.lead_keep_alive()'::regprocedure),
  'integer',
  'lead_keep_alive returns only a number, never a lead'
);
select is(
  (select array_agg(a.attname::text order by a.attnum)
   from pg_attribute a
   where a.attrelid = 'public.restaurant_leads'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('service_role', a.attrelid, a.attnum, 'select')),
  array['id', 'created_at', 'notified_at'],
  'server code reads back only ids and times, never names, emails or phone numbers'
);
select is(
  (select array_agg(a.attname::text order by a.attnum)
   from pg_attribute a
   where a.attrelid = 'public.restaurant_leads'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('service_role', a.attrelid, a.attnum, 'update')),
  array['notified_at'],
  'server code can change only notified_at'
);
select is(
  (select array_agg(a.attname::text order by a.attnum)
   from pg_attribute a
   where a.attrelid = 'public.restaurant_leads'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('service_role', a.attrelid, a.attnum, 'insert')),
  array['restaurant_name', 'contact_name', 'email', 'phone', 'city', 'locale', 'source_path',
    'invite_wording_version', 'invite_wording_hash', 'news_opt_in', 'news_wording_version',
    'news_wording_hash', 'terms_version', 'privacy_version', 'utm_source', 'utm_medium',
    'utm_campaign', 'utm_term', 'utm_content', 'referrer_host', 'device_class', 'browser_language'],
  'server code can add a lead with its consent proof, accepted versions and where it came from, and set nothing else'
);
select is(
  (select array_agg(p.oid::regprocedure::text)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'submit_restaurant_lead'),
  array['submit_restaurant_lead(text,text,text,text,text,text,text,text,text,boolean,text,text,text,text,text,text,text,text,text,text,text,text,text)'],
  'there is one submit_restaurant_lead, the one with the accepted versions and where the lead came from'
);
select ok(
  not has_table_privilege('service_role', 'public.restaurant_leads', 'delete')
  and not has_table_privilege('service_role', 'public.restaurant_leads', 'truncate')
  and not has_table_privilege('service_role', 'public.lead_submission_attempts', 'update')
  and not has_table_privilege('service_role', 'public.lead_submission_attempts', 'truncate'),
  'server code cannot delete leads or rewrite attempts'
);

select tests.as_service();
select throws_ok(
  $$select email from public.restaurant_leads$$,
  '42501', null, 'the service role cannot read lead emails directly'
);
select throws_ok(
  $$update public.restaurant_leads set contact_name = 'Someone Else'$$,
  '42501', null, 'the service role cannot change a lead directly'
);
select throws_ok(
  $$delete from public.restaurant_leads$$,
  '42501', null, 'the service role cannot delete leads'
);

-- ---------------------------------------------------------------------------------------------
-- created and duplicate
-- ---------------------------------------------------------------------------------------------

select outcome as first_outcome, lead_id as first_lead_id
from public.submit_restaurant_lead(
  p_restaurant_name => '  Test Bistro  ',
  p_contact_name => ' Asha Test ',
  p_email => ' Asha@Example.com ',
  p_locale => 'fr',
  p_source_path => '/opening-soon',
  p_invite_wording_version => 'invite-v2',
  p_invite_wording_hash => repeat('a', 64),
  p_terms_version => 'terms-2026-12',
  p_privacy_version => 'privacy-2026-12',
  p_news_opt_in => true,
  p_news_wording_version => 'news-v4',
  p_news_wording_hash => repeat('b', 64),
  p_phone => '+14165550123',
  p_city => ' Toronto ',
  p_ip_hmac => tests.ip('a'),
  p_utm_source => 'instagram',
  p_utm_medium => 'social',
  p_utm_campaign => 'spring launch',
  p_utm_term => 'loyalty app',
  p_utm_content => 'story-1',
  p_referrer_host => 'l.instagram.com',
  p_device_class => 'phone',
  p_browser_language => 'fr-ca'
) \gset

select is(:'first_outcome'::text, 'created', 'server code stores a new lead');

select tests.as_postgres();
select is(
  (select jsonb_build_object(
     'restaurant_name', restaurant_name, 'contact_name', contact_name, 'email', email,
     'phone', phone, 'city', city, 'locale', locale, 'source_path', source_path,
     'invite_wording_version', invite_wording_version, 'invite_wording_hash', invite_wording_hash,
     'news_opt_in', news_opt_in, 'news_wording_version', news_wording_version,
     'news_wording_hash', news_wording_hash, 'terms_version', terms_version,
     'privacy_version', privacy_version, 'utm_source', utm_source, 'utm_medium', utm_medium,
     'utm_campaign', utm_campaign, 'utm_term', utm_term, 'utm_content', utm_content,
     'referrer_host', referrer_host, 'device_class', device_class,
     'browser_language', browser_language, 'notified_at', notified_at,
     'withdrawn_at', withdrawn_at)
   from public.restaurant_leads where id = :'first_lead_id'),
  jsonb_build_object(
    'restaurant_name', 'Test Bistro', 'contact_name', 'Asha Test', 'email', 'Asha@Example.com',
    'phone', '+14165550123', 'city', 'Toronto', 'locale', 'fr', 'source_path', '/opening-soon',
    'invite_wording_version', 'invite-v2', 'invite_wording_hash', repeat('a', 64),
    'news_opt_in', true, 'news_wording_version', 'news-v4', 'news_wording_hash', repeat('b', 64),
    'terms_version', 'terms-2026-12', 'privacy_version', 'privacy-2026-12',
    'utm_source', 'instagram', 'utm_medium', 'social', 'utm_campaign', 'spring launch',
    'utm_term', 'loyalty app', 'utm_content', 'story-1', 'referrer_host', 'l.instagram.com',
    'device_class', 'phone', 'browser_language', 'fr-ca',
    'notified_at', null, 'withdrawn_at', null),
  'the returned id is the stored lead, trimmed, with its consent proof, the versions it accepted and where it came from'
);
select is(
  (select count(*)::int from public.lead_submission_attempts where ip_hmac = tests.ip('a')),
  1, 'the attempt is recorded under the IP hash'
);

select tests.as_service();
select is(tests.submit_lead('no-ip@example.com'), 'created', 'a call without an IP hash is accepted');

select tests.as_postgres();
select is(
  (select count(*)::int from public.lead_submission_attempts),
  1, 'and records no attempt'
);
select is(
  (select row(phone, city, news_opt_in, news_wording_version)::text
   from public.restaurant_leads where email = 'no-ip@example.com'),
  '(,,f,)', 'optional fields stay empty and news is off unless ticked'
);
select is(
  (select row(utm_source, utm_medium, utm_campaign, utm_term, utm_content, referrer_host,
     device_class, browser_language)::text
   from public.restaurant_leads where email = 'no-ip@example.com'),
  '(,,,,,,,)', 'where a lead came from stays empty when the server could not tell'
);

select tests.as_service();
select is(
  (select row(outcome, lead_id)::text
   from public.submit_restaurant_lead(
     p_restaurant_name => 'Another Name',
     p_contact_name => 'Someone Else',
     p_email => 'ASHA@example.COM',
     p_locale => 'en',
     p_source_path => '/',
     p_invite_wording_version => 'invite-v2',
     p_invite_wording_hash => repeat('c', 64),
     p_terms_version => 'terms-2027-01',
     p_privacy_version => 'privacy-2027-01',
     p_ip_hmac => tests.ip('b'),
     p_utm_source => 'google',
     p_referrer_host => 'www.google.com',
     p_device_class => 'desktop',
     p_browser_language => 'en'
   )),
  '(duplicate,)', 'the same email in another case is a duplicate, with no id'
);

select tests.as_postgres();
select is(
  (select array_agg(restaurant_name || ' / ' || contact_name || ' / ' || locale || ' / '
     || terms_version || ' / ' || privacy_version)
   from public.restaurant_leads where lower(email) = 'asha@example.com'),
  array['Test Bistro / Asha Test / fr / terms-2026-12 / privacy-2026-12'],
  'the first record stays exactly as it was, with the versions it accepted'
);
select is(
  (select array_agg(utm_source || ' / ' || referrer_host || ' / ' || device_class || ' / '
     || browser_language)
   from public.restaurant_leads where lower(email) = 'asha@example.com'),
  array['instagram / l.instagram.com / phone / fr-ca'],
  'and keeps where it first came from'
);
select is(
  (select count(*)::int from public.lead_submission_attempts where ip_hmac = tests.ip('b')),
  1, 'a duplicate still counts as an attempt'
);
select throws_ok(
  $$insert into public.restaurant_leads (restaurant_name, contact_name, email, source_path,
    invite_wording_version, invite_wording_hash, terms_version, privacy_version)
    values ('Test Bistro', 'Asha Test', 'asha@EXAMPLE.com', '/opening-soon', 'invite-v2',
      repeat('a', 64), 'terms-2026-12', 'privacy-2026-12')$$,
  '23505', null, 'the table itself keeps one lead per email, whatever the case'
);
select throws_ok(
  $$insert into public.restaurant_leads (restaurant_name, contact_name, email, source_path,
    invite_wording_version, invite_wording_hash)
    values ('Test Bistro', 'Asha Test', 'no-versions@example.com', '/opening-soon', 'invite-v2',
      repeat('a', 64))$$,
  '23502', null, 'the table itself refuses a lead that does not say which terms and notice it accepted'
);

-- ---------------------------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------------------------

select tests.as_service();
select throws_ok(
  $$select tests.submit_lead('blank@example.com', p_restaurant_name => '   ')$$,
  '23514', null, 'a blank restaurant name is refused'
);
select throws_ok(
  $$select tests.submit_lead('long@example.com', p_restaurant_name => repeat('x', 121))$$,
  '23514', null, 'a restaurant name over 120 characters is refused'
);
select throws_ok(
  $$select tests.submit_lead('not-an-email')$$,
  '23514', null, 'an email without a domain is refused'
);
select throws_ok(
  $$select tests.submit_lead('phone@example.com', p_phone => '4165550123')$$,
  '23514', null, 'a phone number not in E.164 form is refused'
);
select throws_ok(
  $$select tests.submit_lead('news-1@example.com', p_news_opt_in => true)$$,
  '23514', null, 'opting in to news without recording its wording is refused'
);
select throws_ok(
  $$select tests.submit_lead('news-2@example.com', p_news_wording_version => 'news-v4',
    p_news_wording_hash => repeat('b', 64))$$,
  '23514', null, 'news wording without the opt-in is refused'
);
select throws_ok(
  $$select tests.submit_lead('hash@example.com', p_invite_wording_hash => 'ABC123')$$,
  '23514', null, 'a consent hash that is not 64 lowercase hex characters is refused'
);
select throws_ok(
  $$select tests.submit_lead('locale@example.com', p_locale => 'de')$$,
  '23514', null, 'only English and French are stored as the locale'
);
select throws_ok(
  $$select tests.submit_lead('path@example.com', p_source_path => '/opening-soon?ref=mail')$$,
  '23514', null, 'the source page is a path without a query string'
);
select throws_ok(
  $$select tests.submit_lead('ip@example.com', '203.0.113.7')$$,
  '23514', null, 'an IP address is never stored, only its hash'
);

-- Where a lead came from: only values that fit, never something a person typed.
select throws_ok(
  $$select tests.submit_lead('utm-1@example.com', p_utm_source => 'Instagram')$$,
  '23514', null, 'campaign tags are stored lowercased'
);
select throws_ok(
  $$select tests.submit_lead('utm-2@example.com', p_utm_campaign => ' spring')$$,
  '23514', null, 'a campaign tag has no space at either end'
);
select throws_ok(
  $$select tests.submit_lead('utm-3@example.com', p_utm_medium => 'asha@example.com')$$,
  '23514', null, 'an email address is not a campaign tag'
);
select throws_ok(
  $$select tests.submit_lead('utm-4@example.com', p_utm_term => repeat('x', 101))$$,
  '23514', null, 'a campaign tag over 100 characters is refused'
);
select throws_ok(
  $$select tests.submit_lead('utm-5@example.com', p_utm_content => 'menu/page')$$,
  '23514', null, 'a campaign tag holds no slash'
);
select throws_ok(
  $$select tests.submit_lead('ref-1@example.com', p_referrer_host => '203.0.113.7')$$,
  '23514', null, 'a referring site is a host name, never an IP address'
);
select throws_ok(
  $$select tests.submit_lead('ref-2@example.com', p_referrer_host => 'https://www.google.com/search')$$,
  '23514', null, 'a referring site is only its host, never its address'
);
select throws_ok(
  $$select tests.submit_lead('ref-3@example.com', p_referrer_host => 'localhost')$$,
  '23514', null, 'a referring site has a domain'
);
select throws_ok(
  $$select tests.submit_lead('device@example.com', p_device_class => 'watch')$$,
  '23514', null, 'the device is a phone, a tablet or a desktop'
);
select throws_ok(
  $$select tests.submit_lead('lang-1@example.com', p_browser_language => 'fr_CA')$$,
  '23514', null, 'a browser language is a language tag'
);
select throws_ok(
  $$select tests.submit_lead('lang-2@example.com', p_browser_language => 'en-US')$$,
  '23514', null, 'a browser language is stored lowercased'
);
select is(
  tests.submit_lead('utm-ok@example.com', p_utm_source => 'google.ads~v2+test',
    p_utm_medium => 'cpc', p_utm_campaign => 'spring launch-2027', p_utm_term => 'loyalty',
    p_utm_content => 'ad_1'),
  'created', 'campaign tags may hold letters, digits, inner spaces and . _ ~ + -'
);
select is(
  tests.submit_lead('ref-ok@example.com', p_referrer_host => 'com.google.android.gm',
    p_device_class => 'tablet', p_browser_language => 'zh-hant'),
  'created', 'an app as the referring site, a tablet and a language with its script are stored'
);
select is(
  tests.submit_lead('ref-idn@example.com', p_referrer_host => 'xn--80ak6aa92e.com',
    p_device_class => 'desktop', p_browser_language => 'en'),
  'created', 'an international domain in its ASCII form is a referring site'
);

-- The versions of the terms and the privacy notice: required on every call and every row.
select throws_ok(
  $$select public.submit_restaurant_lead(
    p_restaurant_name => 'Test Bistro', p_contact_name => 'Asha Test',
    p_email => 'no-terms@example.com', p_locale => 'en', p_source_path => '/opening-soon',
    p_invite_wording_version => 'invite-v2', p_invite_wording_hash => repeat('a', 64),
    p_privacy_version => 'privacy-2026-12')$$,
  '42883', null, 'a call without the terms version is refused'
);
select throws_ok(
  $$select public.submit_restaurant_lead(
    p_restaurant_name => 'Test Bistro', p_contact_name => 'Asha Test',
    p_email => 'no-privacy@example.com', p_locale => 'en', p_source_path => '/opening-soon',
    p_invite_wording_version => 'invite-v2', p_invite_wording_hash => repeat('a', 64),
    p_terms_version => 'terms-2026-12')$$,
  '42883', null, 'a call without the privacy notice version is refused'
);
select throws_ok(
  $$select tests.submit_lead('null-terms@example.com', p_terms_version => null)$$,
  '23502', null, 'a null terms version is refused'
);
select throws_ok(
  $$select tests.submit_lead('null-privacy@example.com', p_privacy_version => null)$$,
  '23502', null, 'a null privacy notice version is refused'
);
select throws_ok(
  $$select tests.submit_lead('blank-terms@example.com', p_terms_version => '')$$,
  '23514', null, 'an empty terms version is refused'
);
select throws_ok(
  $$select tests.submit_lead('long-privacy@example.com', p_privacy_version => repeat('p', 41))$$,
  '23514', null, 'a privacy notice version over 40 characters is refused'
);
select throws_ok(
  $$select tests.submit_lead('blank-privacy@example.com', p_privacy_version => '')$$,
  '23514', null, 'an empty privacy notice version is refused'
);
select throws_ok(
  $$select tests.submit_lead('long-terms@example.com', p_terms_version => repeat('t', 41))$$,
  '23514', null, 'a terms version over 40 characters is refused'
);
-- Only the form LEGAL_VERSIONS uses: the page, a year and a month.
select throws_ok(
  $$select tests.submit_lead('swapped-terms@example.com', p_terms_version => 'privacy-2026-12')$$,
  '23514', null, 'a privacy notice version given as the terms version is refused'
);
select throws_ok(
  $$select tests.submit_lead('swapped-privacy@example.com', p_privacy_version => 'terms-2026-12')$$,
  '23514', null, 'a terms version given as the privacy notice version is refused'
);
select throws_ok(
  $$select tests.submit_lead('undated-terms@example.com', p_terms_version => 'terms')$$,
  '23514', null, 'a terms version with no date is refused'
);
select throws_ok(
  $$select tests.submit_lead('undated-privacy@example.com', p_privacy_version => 'privacy-latest')$$,
  '23514', null, 'a privacy notice version with no date is refused'
);
select throws_ok(
  $$select tests.submit_lead('month-13@example.com', p_terms_version => 'terms-2026-13')$$,
  '23514', null, 'a terms version with a month that does not exist is refused'
);

-- ---------------------------------------------------------------------------------------------
-- Rate limits per IP
-- ---------------------------------------------------------------------------------------------

-- IP a has one attempt so far.
select is(
  tests.submit_leads('a', tests.ip('a'), 4),
  array['created', 'created', 'created', 'created'],
  'one IP may try five times in ten minutes'
);
select is(
  tests.submit_lead('a5@example.com', tests.ip('a')),
  'rate_limited', 'the sixth try within ten minutes is refused'
);
select is(tests.submit_lead('c1@example.com', tests.ip('c')), 'created', 'another IP is not limited');

select tests.as_postgres();
select is(
  (select count(*)::int from public.lead_submission_attempts where ip_hmac = tests.ip('a')),
  5, 'a refused try is not recorded'
);
select is(
  (select count(*)::int from public.restaurant_leads where email = 'a5@example.com'),
  0, 'and stores nothing'
);

update public.lead_submission_attempts set created_at = now() - interval '11 minutes'
where ip_hmac = tests.ip('a');

select tests.as_service();
select is(
  tests.submit_lead('a6@example.com', tests.ip('a')),
  'created', 'after ten minutes the same IP may try again'
);

select tests.as_postgres();
insert into public.lead_submission_attempts (ip_hmac, created_at)
select tests.ip('d'), now() - interval '1 hour' from generate_series(1, 19);

select tests.as_service();
select is(
  tests.submit_leads('d', tests.ip('d'), 2),
  array['created', 'rate_limited'],
  'one IP may try twenty times in a day'
);

-- ---------------------------------------------------------------------------------------------
-- Old attempts
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
insert into public.lead_submission_attempts (ip_hmac, created_at)
select tests.ip('e'), now() - interval '25 hours' from generate_series(1, 25);
insert into public.lead_submission_attempts (ip_hmac, created_at)
select tests.ip('f'), now() - interval '3 days' from generate_series(1, 3);

select tests.as_service();
select is(
  tests.submit_lead('e1@example.com', tests.ip('e')),
  'created', 'attempts older than a day do not count'
);

select tests.as_postgres();
select is(
  (select count(*)::int from public.lead_submission_attempts where ip_hmac = tests.ip('f')),
  0, 'attempts older than two days are deleted'
);
select is(
  (select count(*)::int from public.lead_submission_attempts where ip_hmac = tests.ip('e')),
  26, 'attempts from the last two days are kept'
);

-- ---------------------------------------------------------------------------------------------
-- Global caps
-- ---------------------------------------------------------------------------------------------

delete from public.lead_submission_attempts;
insert into public.lead_submission_attempts (ip_hmac, created_at)
select encode(extensions.digest('bulk:' || i, 'sha256'), 'hex'), now() - interval '1 hour'
from generate_series(1, 500) i;

select tests.as_service();
select is(
  tests.submit_lead('g1@example.com', tests.ip('g')),
  'rate_limited', '500 attempts in a day close the form for every IP'
);
select is(
  tests.submit_lead('g2@example.com'),
  'rate_limited', 'and for calls without an IP hash'
);

select tests.as_postgres();
delete from public.lead_submission_attempts;
insert into public.restaurant_leads (restaurant_name, contact_name, email, source_path,
  invite_wording_version, invite_wording_hash, terms_version, privacy_version)
select 'Bulk Bistro ' || i, 'Bulk Contact', 'bulk' || i || '@example.com', '/opening-soon',
  'invite-v2', repeat('a', 64), 'terms-2026-12', 'privacy-2026-12'
from generate_series(1, 200 - (select count(*)::int from public.restaurant_leads)) i;

select tests.as_service();
select is(
  tests.submit_lead('h1@example.com'),
  'rate_limited', '200 leads in a day close the form, with or without an IP hash'
);

select tests.as_postgres();
update public.restaurant_leads set created_at = created_at - interval '25 hours';

select tests.as_service();
select is(
  tests.submit_lead('h1@example.com', tests.ip('h')),
  'created', 'leads older than a day do not count toward the cap'
);

-- ---------------------------------------------------------------------------------------------
-- mark_restaurant_lead_notified
-- ---------------------------------------------------------------------------------------------

select lives_ok(
  'select public.mark_restaurant_lead_notified(' || quote_literal(:'first_lead_id') || ')',
  'server code records that the notification went out'
);

select tests.as_postgres();
select isnt(
  (select notified_at from public.restaurant_leads where id = :'first_lead_id'),
  null, 'notified_at is set'
);

update public.restaurant_leads set notified_at = '2026-12-01 10:00:00+00' where id = :'first_lead_id';

select tests.as_service();
select lives_ok(
  'select public.mark_restaurant_lead_notified(' || quote_literal(:'first_lead_id') || ')',
  'marking the same lead again is harmless'
);
select lives_ok(
  $$select public.mark_restaurant_lead_notified(gen_random_uuid())$$,
  'marking an unknown lead is harmless'
);

select tests.as_postgres();
select is(
  (select notified_at from public.restaurant_leads where id = :'first_lead_id'),
  '2026-12-01 10:00:00+00'::timestamptz, 'notified_at is set only once'
);
select is(
  (select count(*)::int from public.restaurant_leads where notified_at is not null),
  1, 'no other lead is marked'
);

-- ---------------------------------------------------------------------------------------------
-- lead_keep_alive
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
update public.restaurant_leads set created_at = now() - interval '2 days';

select tests.as_service();
select is(public.lead_keep_alive(), 0, 'the keep-alive counts no lead older than a day');

select tests.as_postgres();
update public.restaurant_leads set created_at = now() - interval '23 hours'
where id = :'first_lead_id';

select tests.as_service();
select is(tests.submit_lead('keep-alive@example.com'), 'created', 'a new lead arrives');
select is(
  public.lead_keep_alive(), 2,
  'the keep-alive counts the leads of the last 24 hours, as server code'
);

select tests.as_postgres();
select is(
  (select provolatile::text from pg_proc where oid = 'public.lead_keep_alive()'::regprocedure),
  's',
  'the keep-alive only reads (stable)'
);

select * from finish();
rollback;
