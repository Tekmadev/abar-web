-- Ordered before: get_my_ordered_before() finds the dishes a guest ordered on at least 2 visits
-- to a restaurant, from their own orders and the lines they added in groups, and nobody else's.
begin;
create extension if not exists pgtap with schema extensions;
\ir helpers.psql
select plan(20);

-- More dishes at A: a pizza, a salad, a soup, and eleven more for the limit.
insert into public.menu_items (id, section_id, restaurant_id, name, base_price_cents)
select tests.uid('item_a_' || d), tests.uid('section_a_published'), tests.uid('rest_a'), initcap(d), 1000
from unnest(array['pizza', 'salad', 'soup']) d
union all
select tests.uid('item_a_n' || n), tests.uid('section_a_published'), tests.uid('rest_a'), 'Dish ' || n, 1000
from generate_series(1, 11) n;

-- An order placed by p_user at p_rest, p_ago before now, with one line per dish (null: a dish
-- that was taken off the menu since).
create function tests.ordered(
  p_name text, p_user text, p_rest text, p_status public.order_status, p_ago interval, p_dishes text[]
)
returns void
language plpgsql
as $$
begin
  insert into public.orders (id, restaurant_id, user_id, channel, status, subtotal_cents, currency,
    idempotency_key, created_at)
  values (tests.uid(p_name), tests.uid(p_rest), tests.uid(p_user), 'app', p_status, 1000, 'CAD',
    'ordered-before-' || p_name, now() - p_ago);
  insert into public.order_items (order_id, restaurant_id, item_id, name_snapshot, quantity,
    unit_price_cents, line_total_cents, position)
  select tests.uid(p_name), tests.uid(p_rest), case when d is not null then tests.uid(d) end,
    coalesce(d, 'Old special'), 1, 1000, 1000, n::integer
  from unnest(p_dishes) with ordinality as x (d, n);
end;
$$;

-- The dishes of an answer by name, with their visits. Guests cannot read menu rows themselves.
create function tests.dishes(p_answer jsonb)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(m.name || ' ' || (e ->> 'times'), ', ' order by n), '')
  from jsonb_array_elements(p_answer) with ordinality as a (e, n)
  join public.menu_items m on m.id = (e ->> 'item_id')::uuid
$$;

-- Gita at A. The seeded order of spaghetti is still new, so it does not count yet.
select tests.ordered('g1', 'guest_g', 'rest_a', 'served', '10 days', array['item_a_pizza', 'item_a_published', null]);
select tests.ordered('g2', 'guest_g', 'rest_a', 'served', '5 days', array['item_a_pizza', 'item_a_pizza', null]);
select tests.ordered('g3', 'guest_g', 'rest_a', 'cancelled', '3 days', array['item_a_published']);
select tests.ordered('g4', 'guest_g', 'rest_a', 'accepted', '1 day', array['item_a_salad']);
select tests.ordered('g5', 'guest_g', 'rest_a', 'ready', '2 days', array['item_a_salad']);
-- And at B, twice.
select tests.ordered('gb1', 'guest_g', 'rest_b', 'served', '4 days', array['item_b_published']);
select tests.ordered('gb2', 'guest_g', 'rest_b', 'preparing', '1 hour', array['item_b_published']);

select tests.authenticate_as('guest_g');
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_a'))),
  'Salad 2, Pizza 2',
  'two dishes ordered on two visits, the latest first; two of a dish in one order is one visit'
);
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.get_my_ordered_before(tests.uid('rest_a')) -> 0) k),
  array['item_id', 'last_ordered_at', 'times'],
  'each dish is its id, how many visits, and the last one'
);
select is(
  (public.get_my_ordered_before(tests.uid('rest_a')) -> 0 ->> 'last_ordered_at')::timestamptz,
  now() - interval '1 day',
  'the last visit is the latest order with the dish'
);
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_b'))),
  'Spaghetti 2',
  'another restaurant has its own'
);
select is(public.get_my_ordered_before(null), '[]'::jsonb, 'no restaurant, no dishes');

select tests.as_postgres();
select tests.ordered('g6', 'guest_g', 'rest_a', 'served', '20 days', array['item_a_pizza']);
select tests.authenticate_as('guest_g');
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_a'))),
  'Pizza 3, Salad 2',
  'more visits come first; new and cancelled orders, and dishes taken off the menu, never count'
);

select tests.authenticate_as('guest_h');
select is(public.get_my_ordered_before(tests.uid('rest_a')), '[]'::jsonb, 'Hari sees none of Gita''s');
select tests.authenticate_as('stranger');
select is(public.get_my_ordered_before(tests.uid('rest_a')), '[]'::jsonb, 'nor does someone with no orders');
select tests.authenticate_as_anonymous('anon_x');
select is(public.get_my_ordered_before(tests.uid('rest_a')), '[]'::jsonb, 'nor an app session that ordered nothing');

-- A group at A: Hari is the host, so its rounds are placed for him, and Gita has a seat.
select tests.as_postgres();
insert into private.group_orders (id, restaurant_id, table_id, table_label, started_by_guest_id, request_id)
values
  (tests.uid('group_1'), tests.uid('rest_a'), tests.uid('table_a'), '12', tests.uid('guest_h'), tests.uid('group request 1')),
  (tests.uid('group_2'), tests.uid('rest_a'), tests.uid('table_a'), '12', tests.uid('guest_h'), tests.uid('group request 2'));
insert into private.group_members (id, group_id, restaurant_id, guest_id, status, is_host, seat)
select tests.uid(grp || ' ' || who), tests.uid(grp), tests.uid('rest_a'), tests.uid(who), 'in', who = 'guest_h',
  case when who = 'guest_h' then 0 else 1 end
from unnest(array['group_1', 'group_2']) grp, unnest(array['guest_h', 'guest_g']) who;

create function tests.round(p_name text, p_group text, p_round integer, p_status public.order_status,
  p_lines text[][])
returns void
language plpgsql
as $$
begin
  insert into public.orders (id, restaurant_id, user_id, guest_id, channel, status, subtotal_cents,
    currency, idempotency_key, group_id, group_round)
  values (tests.uid(p_name), tests.uid('rest_a'), tests.uid('guest_h'), tests.uid('guest_h'), 'app',
    p_status, 1000, 'CAD', 'ordered-before-' || p_name, tests.uid(p_group), p_round);
  insert into public.order_items (order_id, restaurant_id, item_id, name_snapshot, quantity,
    unit_price_cents, line_total_cents, position, group_member_id)
  select tests.uid(p_name), tests.uid('rest_a'), tests.uid(p_lines[i][2]), 'Dish', 1, 1000, 1000, i,
    tests.uid(p_group || ' ' || p_lines[i][1])
  from generate_subscripts(p_lines, 1) i;
end;
$$;

-- Gita has soup in both rounds of one group: one visit. Hari has pizza.
select tests.round('r1', 'group_1', 1, 'served', array[['guest_g', 'item_a_soup'], ['guest_h', 'item_a_pizza']]);
select tests.round('r2', 'group_1', 2, 'served', array[['guest_g', 'item_a_soup'], ['guest_h', 'item_a_salad']]);
-- In another group her round was cancelled.
select tests.round('r3', 'group_2', 1, 'cancelled', array[['guest_g', 'item_a_soup'], ['guest_h', 'item_a_salad']]);

select tests.authenticate_as('guest_g');
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_a'))),
  'Pizza 3, Salad 2',
  'the rounds of one group are one visit, and a cancelled round never counts'
);
select tests.as_postgres();
select tests.ordered('g7', 'guest_g', 'rest_a', 'served', '30 days', array['item_a_soup']);
select tests.authenticate_as('guest_g');
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_a'))),
  'Pizza 3, Soup 2, Salad 2',
  'a dish she chose in a group and on her own is two visits, the group being her latest'
);

select tests.authenticate_as('guest_h');
select is(
  public.get_my_ordered_before(tests.uid('rest_a')),
  '[]'::jsonb,
  'the host, whose name the rounds carry, counts only the dishes he chose himself, once per group'
);
select tests.as_postgres();
select tests.ordered('h1', 'guest_h', 'rest_a', 'served', '7 days', array['item_a_pizza']);
select tests.authenticate_as('guest_h');
select is(
  tests.dishes(public.get_my_ordered_before(tests.uid('rest_a'))),
  'Pizza 2',
  'his pizza in the group and on his own: never Gita''s soup'
);

-- An app session that ordered eleven dishes twice gets the first ten.
select tests.as_postgres();
select tests.ordered('y' || v, 'anon_y', 'rest_a', 'served', make_interval(days => v),
  array(select 'item_a_n' || n from generate_series(1, 11) n))
from generate_series(1, 2) v;
select tests.authenticate_as_anonymous('anon_y');
select is(jsonb_array_length(public.get_my_ordered_before(tests.uid('rest_a'))), 10, 'at most ten dishes');
select is(
  (select array_agg((e ->> 'item_id')::uuid order by n)
   from jsonb_array_elements(public.get_my_ordered_before(tests.uid('rest_a'))) with ordinality a (e, n)),
  (select array_agg(id order by id) from (
    select tests.uid('item_a_n' || n) id from generate_series(1, 11) n order by 1 limit 10
  ) x),
  'dishes as close as that keep one order'
);
select tests.as_postgres();
select is(
  (select count(*)::integer from public.orders where user_id = tests.uid('anon_y')),
  2,
  'and their orders are all kept: reading them changes nothing'
);

-- Who may ask.
select tests.as_anon();
select throws_ok(
  $$ select public.get_my_ordered_before(tests.uid('rest_a')) $$,
  '42501', null, 'not signed in: refused'
);
select tests.as_service();
select throws_ok(
  $$ select public.get_my_ordered_before(tests.uid('rest_a')) $$,
  '42501', null, 'the service role acts for nobody, so it may not call it'
);
select tests.as_postgres();
select ok(
  has_function_privilege('authenticated', 'public.get_my_ordered_before(uuid)', 'execute'),
  'signed-in people and app sessions may'
);
select is(
  (select provolatile from pg_proc where oid = 'public.get_my_ordered_before(uuid)'::regprocedure),
  's',
  'it only reads'
);

select * from finish();
rollback;
