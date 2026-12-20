-- The dashboard's numbers: scans and visits counted by the restaurant's own day, what each number
-- adds up, the days before to compare with, and who may read them.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(41);

-- The shared world has things of today; these tests bring their own ratings.
delete from public.ratings where restaurant_id = tests.uid('rest_a');

create function tests.today()
returns date
language sql
security definer
as $$
  select (now() at time zone timezone)::date from public.restaurants where id = tests.uid('rest_a')
$$;
-- A time of a day, so many days ago, where restaurant A is.
create function tests.ago(p_days integer, p_time time default '12:00')
returns timestamptz
language sql
security definer
as $$
  select (tests.today() - p_days + p_time) at time zone timezone
  from public.restaurants where id = tests.uid('rest_a')
$$;
create function tests.numbers(p_days integer default 7)
returns jsonb
language sql
as $$ select public.get_restaurant_numbers(tests.uid('rest_a'), p_days) $$;

-- ---------------------------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$select tests.numbers()$$, '42501', null, 'nobody reads them without signing in');
select tests.as_service();
select throws_ok($$select tests.numbers()$$, '42501', null, 'the service role does not');
select tests.authenticate_as_anonymous('anon_x');
select throws_ok($$select tests.numbers()$$, '42501', null, 'nor an anonymous session');
select tests.authenticate_as('guest_g');
select throws_ok($$select tests.numbers()$$, '42501', null, 'nor a guest of the restaurant');
select tests.authenticate_as('owner_b');
select throws_ok($$select tests.numbers()$$, '42501', null, 'nor the owner of another one');
select tests.authenticate_as('manager_a');
select lives_ok($$select tests.numbers()$$, 'a manager reads them');
select throws_ok(
  $$select count(*) from private.scan_days$$, '42501', null, 'the days of scans are nobody''s to read'
);
select throws_ok(
  $$select count(*) from private.visit_days$$, '42501', null, 'nor the days of visits'
);
select throws_ok(
  $$select private.restaurant_numbers(tests.uid('rest_a'), current_date, current_date)$$,
  '42501', null, 'nor the sums without the check'
);
select throws_ok($$select tests.numbers(8)$$, '22023', null, 'only for 7, 30 or 90 days');
select throws_ok($$select tests.numbers(null)$$, '22023', null, 'and not for none');

-- ---------------------------------------------------------------------------------------------
-- Counting by day
-- ---------------------------------------------------------------------------------------------

select tests.as_anon();
select is((select count(*) from public.resolve_qr_code('TESTQRA2')), 1::bigint, 'a guest scans a code');
select is((select count(*) from public.resolve_qr_code('testqr-a2')), 1::bigint, 'and another one does');
select is_empty($$select * from public.resolve_qr_code('ZZZZZZZZ')$$, 'a code that is none');
select tests.as_postgres();
select results_eq(
  $$select restaurant_id, day, scans from private.scan_days$$,
  $$values (tests.uid('rest_a'), tests.today(), 2)$$,
  'each scan counts for its day, and what is no code does not'
);
select is(
  (select scan_count from public.qr_codes where code = 'TESTQRA2'), 2, 'and for the code, as before'
);

insert into public.qr_codes (code, restaurant_id, kind) values ('TESTQRD2', tests.uid('rest_d'), 'counter');
select tests.authenticate_as('owner_d');
select is((select count(*) from public.resolve_qr_code('TESTQRD2')), 1::bigint, 'an owner tries a code of a draft');
select tests.as_postgres();
select is_empty(
  $$select 1 from private.scan_days where restaurant_id = tests.uid('rest_d')$$,
  'which is no scan of a guest'
);

insert into public.guests (id, user_id, first_name, phone_e164)
values (tests.uid('guest_n'), tests.uid('stranger'), 'Nour', '+14165550103');
select private.record_visit(tests.uid('guest_n'), tests.uid('rest_a'));
select private.record_visit(tests.uid('guest_n'), tests.uid('rest_a'));
select results_eq(
  $$select day, returning_guest from private.visit_days where guest_id = tests.uid('guest_n')$$,
  $$values (tests.today(), false)$$,
  'a first visit, once a day'
);
update public.guest_restaurants set last_visit_at = tests.ago(3)
where restaurant_id = tests.uid('rest_a') and guest_id = tests.uid('guest_h');
select private.record_visit(tests.uid('guest_h'), tests.uid('rest_a'));
select results_eq(
  $$select day, returning_guest from private.visit_days where guest_id = tests.uid('guest_h')$$,
  $$values (tests.today(), true)$$,
  'someone who was here before comes back'
);

-- ---------------------------------------------------------------------------------------------
-- The numbers
-- ---------------------------------------------------------------------------------------------

insert into private.scan_days (restaurant_id, day, scans) values
  (tests.uid('rest_a'), tests.today() - 6, 10),
  (tests.uid('rest_a'), tests.today() - 7, 100),
  (tests.uid('rest_a'), tests.today() - 13, 200),
  (tests.uid('rest_a'), tests.today() - 14, 1000),
  (tests.uid('rest_b'), tests.today(), 5000);

-- Gita came twice this week, the second time as a returning guest; and once the week before.
insert into private.visit_days (restaurant_id, guest_id, day, returning_guest) values
  (tests.uid('rest_a'), tests.uid('guest_g'), tests.today() - 8, false),
  (tests.uid('rest_a'), tests.uid('guest_g'), tests.today() - 5, true),
  (tests.uid('rest_a'), tests.uid('guest_g'), tests.today() - 1, true);

-- Either side of midnight where the restaurant is, at the start of the seven days.
update public.guest_restaurants set first_seen_at = tests.ago(6, '00:00')
where restaurant_id = tests.uid('rest_a') and guest_id = tests.uid('guest_g');
update public.guest_restaurants set first_seen_at = tests.ago(7, '23:59:59')
where restaurant_id = tests.uid('rest_a') and guest_id = tests.uid('guest_h');

update public.rewards
set issued_at = tests.ago(9), status = 'redeemed', redeemed_at = tests.ago(2)
where id = tests.uid('reward_guest_g_rest_a');
insert into public.rewards (offer_id, guest_id, restaurant_id, code, status, expires_at, rules_snapshot)
values (
  tests.uid('offer_a'), tests.uid('guest_n'), tests.uid('rest_a'), 'VVV222', 'void',
  now() + interval '14 days', '{}'
);

insert into public.orders (restaurant_id, channel, subtotal_cents, currency, idempotency_key, status,
  created_at)
values
  (tests.uid('rest_a'), 'web', 3050, 'CAD', 'numbers-1', 'new', now()),
  (tests.uid('rest_a'), 'web', 9900, 'CAD', 'numbers-2', 'cancelled', now());

insert into public.ratings (restaurant_id, guest_id, stars, created_at) values
  (tests.uid('rest_a'), tests.uid('guest_g'), 5, tests.ago(1)),
  (tests.uid('rest_a'), tests.uid('guest_h'), 4, tests.ago(2)),
  (tests.uid('rest_a'), tests.uid('guest_n'), 4, tests.ago(0, '00:01'));

select tests.authenticate_as('owner_a');
select is((tests.numbers() ->> 'to')::date, tests.today(), 'up to today, where the restaurant is');
select is((tests.numbers() ->> 'from')::date, tests.today() - 6, 'seven days, today included');
select is((tests.numbers() #>> '{now,scans}')::int, 12, 'scans of those days');
select is((tests.numbers() #>> '{before,scans}')::int, 300, 'and of the seven before');
select is((tests.numbers(30) #>> '{now,scans}')::int, 1312, 'thirty days hold more');
select is((tests.numbers(90) #>> '{before,scans}')::int, 0, 'nothing is nought');
select is(
  (tests.numbers() #>> '{now,new_guests}')::int, 2, 'new guests from the first midnight on'
);
select is((tests.numbers() #>> '{before,new_guests}')::int, 1, 'and the one a second before it');
select is((tests.numbers() #>> '{now,visitors}')::int, 3, 'a guest who came twice is one guest');
select is((tests.numbers() #>> '{now,returning}')::int, 2, 'two of them had been here before');
select is((tests.numbers() #>> '{before,returning}')::int, 0, 'nobody had, the week before');
select is((tests.numbers() #>> '{now,rewards_claimed}')::int, 1, 'a reward that was taken back is none');
select is((tests.numbers() #>> '{now,rewards_redeemed}')::int, 1, 'redeemed counts on its own day');
select is((tests.numbers() #>> '{before,rewards_claimed}')::int, 1, 'and claimed on its own');
select is((tests.numbers() #>> '{now,orders}')::int, 2, 'orders, without the cancelled');
select is((tests.numbers() #>> '{now,order_cents}')::int, 5050, 'and what they come to');
select is((tests.numbers() #>> '{now,stars}')::numeric, 4.3, 'the average of the ratings');
select is(tests.numbers() #> '{before,stars}', 'null'::jsonb, 'which nothing has none of');

-- ---------------------------------------------------------------------------------------------
-- What to do next
-- ---------------------------------------------------------------------------------------------

select is(
  tests.numbers() -> 'next',
  '{"codes": true, "scanned": true, "gift": true, "rewards": false, "staff": true, "waiting": 1}'::jsonb,
  'what there is, and what is missing'
);
select tests.authenticate_as('owner_d');
select is(
  public.get_restaurant_numbers(tests.uid('rest_d'), 7) ->> 'opened_on', null,
  'a draft is not open'
);

-- ---------------------------------------------------------------------------------------------
-- A guest who is deleted
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
delete from public.ratings where guest_id = tests.uid('guest_n');
delete from public.guest_restaurants where guest_id = tests.uid('guest_n');
select is_empty(
  $$select 1 from private.visit_days where guest_id = tests.uid('guest_n')$$,
  'takes the days of their visits along'
);

select * from finish();
rollback;
