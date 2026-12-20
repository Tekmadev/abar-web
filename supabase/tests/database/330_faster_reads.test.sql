-- Read policies that look up who is asking once per query (20270101090000_faster_reads).
-- What each person may read, table by table, is in 020_rls_visibility. This file covers how the
-- policies are written, and someone who is both a guest and a manager.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(33);

-- ---------------------------------------------------------------------------------------------
-- How the policies are written
-- ---------------------------------------------------------------------------------------------

select is(
  (select array_agg(d.question order by d.question)
   from (
     select p.tablename || ', ' || c.cmd || ', ' || r.role as question
     from pg_policies p
     cross join unnest(p.roles) as r (role)
     cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as c (cmd)
     where p.schemaname = 'public' and p.permissive = 'PERMISSIVE' and p.cmd in (c.cmd, 'ALL')
     group by 1
     having count(*) > 1
   ) d),
  null,
  'no table has two policies for the same role and command'
);

select is(
  (select array_agg(p.tablename || ': ' || p.policyname order by p.tablename, p.policyname)
   from pg_policies p
   where p.schemaname = 'public' and p.cmd in ('SELECT', 'ALL')
     and p.qual ~ 'private\.' and p.qual !~ 'private\.(my_guest_id|my_restaurant_ids)\(\)'),
  null,
  'every read policy that asks a helper asks one that is looked up once per query'
);

select is(
  (select array_agg(p.tablename || ': ' || p.policyname order by p.tablename, p.policyname)
   from pg_policies p
   where p.schemaname = 'public' and p.cmd in ('SELECT', 'ALL') and p.qual ~ 'is_member'),
  null,
  'no read policy checks membership row by row'
);

-- Queries that name no guest, as the app's count of a guest's rewards does: the policy has to.
-- Reading a whole table is made too costly to choose, which leaves the plans the policy allows.
create function tests.plan_of(p_sql text)
returns text
language plpgsql
as $$
declare
  v_line text;
  v_plan text := '';
begin
  for v_line in execute 'explain (costs off) ' || p_sql loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  return v_plan;
end;
$$;
grant execute on function tests.plan_of(text) to authenticated;

set local enable_seqscan = off;
set local enable_indexonlyscan = off;
select tests.authenticate_as('guest_g');
select ok(
  tests.plan_of('select count(*) from public.rewards') ~ 'Index Cond: \(+guest_id = ',
  'a guest''s rewards are found by their guest id, through the index'
);
select ok(
  tests.plan_of('select id from public.legal_acceptances limit 1') ~ 'Index Cond: \(+guest_id = ',
  'and so is what they agreed to'
);
select ok(
  tests.plan_of('select id from public.order_items') !~ 'Seq Scan on order_items',
  'a diner''s dishes are found without reading every order'
);
select tests.as_postgres();
reset enable_seqscan;
reset enable_indexonlyscan;

-- ---------------------------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('guest_g');
select is(private.my_guest_id(), tests.uid('guest_g'), 'a guest is told their own guest id');
select is(private.my_restaurant_ids(), '{}'::uuid[], 'a guest runs no restaurant');

select tests.authenticate_as('owner_a');
select is(private.my_guest_id(), null::uuid, 'an owner without a guest profile has no guest id');
select is(private.my_restaurant_ids(), array[tests.uid('rest_a')], 'an owner runs their restaurant');

select tests.authenticate_as('manager_a');
select is(private.my_restaurant_ids(), array[tests.uid('rest_a')], 'and so does a manager');

select tests.authenticate_as_anonymous('anon_x');
select is(private.my_guest_id(), null::uuid, 'an anonymous session has no guest id');
select is(private.my_restaurant_ids(), '{}'::uuid[], 'and runs no restaurant');

-- ---------------------------------------------------------------------------------------------
-- Guest G becomes a manager of restaurant B: their own things at A, and everything at B.
-- Guest H was at both, so what H has at A is what must stay hidden.
-- ---------------------------------------------------------------------------------------------

select tests.as_postgres();
insert into public.restaurant_members (restaurant_id, user_id, role)
values (tests.uid('rest_b'), tests.uid('guest_g'), 'manager');

select tests.authenticate_as('guest_g');
select is(tests.visible(t.name), 2, 'their own and their restaurant''s rows of ' || t.name)
from unnest(array[
  'bills', 'guest_restaurants', 'order_events', 'order_items', 'orders', 'points_ledger',
  'ratings', 'referrals', 'rewards'
]) as t (name);
select is(tests.visible(t.name), 1, 'only what is their own of ' || t.name)
from unnest(array['consents', 'guests', 'legal_acceptances']) as t (name);
select is(
  (select count(*)::int from public.rewards r
   where r.restaurant_id = tests.uid('rest_a') and r.guest_id = tests.uid('guest_h')),
  0,
  'another guest''s reward at a restaurant they do not run stays hidden'
);
select is(
  (select count(*)::int from public.points_ledger p
   where p.restaurant_id = tests.uid('rest_a') and p.guest_id = tests.uid('guest_h')),
  0,
  'and so do that guest''s points'
);

-- Guest H still sees only their own, and nothing of G's.
select tests.authenticate_as('guest_h');
select is(tests.visible('rewards'), 2, 'the other guest sees their own rewards');
select is(
  (select count(*)::int from public.orders o where o.user_id = tests.uid('guest_g')),
  0,
  'and none of the manager''s orders'
);

-- Leaving the restaurant takes its rows away again.
select tests.as_postgres();
delete from public.restaurant_members
where restaurant_id = tests.uid('rest_b') and user_id = tests.uid('guest_g');
select tests.authenticate_as('guest_g');
select is(tests.visible('orders'), 1, 'someone who left a restaurant sees only their own orders');
select is(tests.visible('rewards'), 1, 'and only their own rewards');
select is(tests.visible('menus'), 0, 'and none of its menus');

select tests.as_postgres();
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'is_guest'),
  0,
  'the row by row helper for guests is gone'
);

select * from finish();
rollback;
