// The fictional world of the load test (scripts/load.mjs): 50 restaurants with full menus, and the
// weeks of guests, rewards, points and orders behind them, so that tables have the size they
// would have after a season. Made by SQL in one go, with triggers off.
import { createHash } from 'node:crypto';

export const WORLD = {
  restaurants: 50,
  sections: 12,
  dishesPerSection: 8,
  tables: 15,
  /** People with a menu open at the same time, and how many of them have an account. */
  diners: 500,
  accounts: 150,
  /** Guests so far. The diners with an account are the first of them. */
  guests: 20_000,
  rewardsPerGuest: 3,
  pointsPerGuest: 5,
  /** Orders each restaurant served before today, 40 a day. */
  pastOrders: 2000,
  /** What is on a board when the evening starts: orders being made, and orders served today. */
  activeOrders: 12,
  servedToday: 60,
};

/** The same id here and in SQL (`pg_temp.id`) for the same name. */
export function id(name) {
  const hex = [...createHash('md5').update(`abar-load:${name}`).digest('hex')];
  hex[12] = '4';
  hex[16] = '8';
  return hex.join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Dishes sold in two sizes, so an order has to name one. */
export const hasSizes = (section, dish) => (section * WORLD.dishesPerSection + dish) % 3 === 0;

export function seedWorld() {
  const w = WORLD;
  return `
begin;
set local session_replication_role = replica;
set local search_path = public, extensions;

create function pg_temp.id(p_name text) returns uuid language sql immutable as $$
  select overlay(overlay(md5('abar-load:' || p_name) placing '4' from 13) placing '8' from 17)::uuid
$$;
-- The n-th code of a given length, in the alphabet codes are made of.
create function pg_temp.code(p_n bigint, p_length int) returns text language sql immutable as $$
  select string_agg(
    substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', ((p_n / (30::numeric ^ i)::bigint) % 30)::int + 1, 1),
    '' order by i desc)
  from generate_series(0, p_length - 1) i
$$;

insert into auth.users (id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select pg_temp.id(name), 'authenticated', 'authenticated', anonymous, '{}', '{}', now(), now()
from (
  select 'guest' || n as name, false as anonymous from generate_series(1, ${w.guests}) n
  union all select 'diner' || n, true from generate_series(${w.accounts + 1}, ${w.diners}) n
  union all select 'tablet' || n, true from generate_series(1, ${w.restaurants}) n
) u;

insert into public.restaurants (id, slug, name, status, opened_at, city)
select pg_temp.id('r' || r), 'load-' || r, 'Load Kitchen ' || r, 'live', now(), 'Toronto'
from generate_series(1, ${w.restaurants}) r;

insert into public.menus (id, restaurant_id, name, status, published_at)
select pg_temp.id('m' || r), pg_temp.id('r' || r), 'Dinner', 'published', now()
from generate_series(1, ${w.restaurants}) r;

insert into public.menu_sections (id, menu_id, restaurant_id, name, position)
select pg_temp.id('s' || r || '-' || s), pg_temp.id('m' || r), pg_temp.id('r' || r), 'Section ' || s, s
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.sections}) s;

insert into public.menu_items (id, section_id, restaurant_id, name, description, base_price_cents, position, badges)
select pg_temp.id('i' || r || '-' || s || '-' || i), pg_temp.id('s' || r || '-' || s), pg_temp.id('r' || r),
  'Dish ' || s || '.' || i,
  'Slow cooked with garlic, onion and tomato, finished with fresh herbs and served with warm bread.',
  900 + 100 * ((s * 7 + i * 3) % 20), i, case when i = 1 then array['popular'] else '{}' end
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.sections}) s,
  generate_series(1, ${w.dishesPerSection}) i;

insert into public.item_variants (id, item_id, restaurant_id, name, price_cents, position, is_default)
select pg_temp.id('v' || r || '-' || s || '-' || i || '-' || v), pg_temp.id('i' || r || '-' || s || '-' || i),
  pg_temp.id('r' || r), case v when 1 then 'Regular' else 'Large' end, 1200 + 400 * v, v, v = 1
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.sections}) s,
  generate_series(1, ${w.dishesPerSection}) i, generate_series(1, 2) v
where (s * ${w.dishesPerSection} + i) % 3 = 0;

insert into public.modifier_groups (id, restaurant_id, name, min_select, max_select, position)
select pg_temp.id('g' || r || '-' || g), pg_temp.id('r' || r), 'Extras ' || g, 0, 3, g
from generate_series(1, ${w.restaurants}) r, generate_series(1, 6) g;

insert into public.modifier_options (id, group_id, restaurant_id, name, price_delta_cents, position)
select pg_temp.id('o' || r || '-' || g || '-' || o), pg_temp.id('g' || r || '-' || g), pg_temp.id('r' || r),
  'Extra ' || o, 50 * o, o
from generate_series(1, ${w.restaurants}) r, generate_series(1, 6) g, generate_series(1, 5) o;

insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
select pg_temp.id('i' || r || '-' || s || '-' || i), pg_temp.id('g' || r || '-' || ((s + i + k) % 6 + 1)),
  pg_temp.id('r' || r), k
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.sections}) s,
  generate_series(1, ${w.dishesPerSection}) i, generate_series(0, 1) k;

insert into public.item_tags (item_id, tag_code, restaurant_id, status, source, confirmed_at)
select pg_temp.id('i' || r || '-' || s || '-' || i), t.code, pg_temp.id('r' || r), 'contains', 'owner', now()
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.sections}) s,
  generate_series(1, ${w.dishesPerSection}) i,
  lateral (select code from public.tags order by md5(code || s || i) limit 3) t;

insert into public.dining_tables (id, restaurant_id, label, position)
select pg_temp.id('t' || r || '-' || t), pg_temp.id('r' || r), t::text, t
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.tables}) t;

insert into public.qr_codes (code, restaurant_id, table_id, kind)
select pg_temp.code(r * 100 + t, 8), pg_temp.id('r' || r), pg_temp.id('t' || r || '-' || t), 'table'
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.tables}) t;

insert into public.devices (id, restaurant_id, label, auth_user_id)
select pg_temp.id('d' || r), pg_temp.id('r' || r), 'Kitchen', pg_temp.id('tablet' || r)
from generate_series(1, ${w.restaurants}) r;

insert into public.offers (id, restaurant_id, kind, title, reward_description)
select pg_temp.id('w' || r), pg_temp.id('r' || r), 'welcome', 'Welcome gift', 'A free dessert'
from generate_series(1, ${w.restaurants}) r;

-- A fictional number of their own each (555-01xx, in as many area codes as that takes): a welcome
-- gift is one per number.
insert into public.guests (id, user_id, first_name, phone_e164, email)
select pg_temp.id('guest' || n), pg_temp.id('guest' || n), 'Guest',
  '+1' || (201 + (n - 1) / 100) || '555' || lpad((100 + (n - 1) % 100)::text, 4, '0'),
  'guest' || n || '@example.test'
from generate_series(1, ${w.guests}) n;

insert into public.legal_acceptances (guest_id, terms_version, privacy_version, source)
select pg_temp.id('guest' || n), 'terms-2026-12', 'privacy-2026-12', 'web_sign_up'
from generate_series(1, ${w.guests}) n;

insert into public.guest_restaurants (guest_id, restaurant_id, visit_count, points_balance)
select pg_temp.id('guest' || n), pg_temp.id('r' || ((n + k * 11) % ${w.restaurants} + 1)), 3, 50
from generate_series(1, ${w.guests}) n, generate_series(1, 2) k;

insert into public.rewards (offer_id, guest_id, restaurant_id, code, status, issued_at, expires_at, redeemed_at,
  rules_snapshot, title, description)
select pg_temp.id('w' || x.r), pg_temp.id('guest' || x.n), pg_temp.id('r' || x.r),
  pg_temp.code(x.n * 10 + x.k, 6), case when x.k = 1 then 'active' else 'redeemed' end::public.reward_status,
  x.issued, now() + interval '10 days', case when x.k > 1 then x.issued + interval '1 day' end, '{}',
  'Welcome gift', 'A free dessert'
from (
  select n, k, (n + k * 11) % ${w.restaurants} + 1 as r, now() - make_interval(days => 2 + n % 60) as issued
  from generate_series(1, ${w.guests}) n, generate_series(1, ${w.rewardsPerGuest}) k
) x;

insert into public.points_ledger (guest_id, restaurant_id, delta, reason, created_at)
select pg_temp.id('guest' || n), pg_temp.id('r' || ((n + k * 11) % ${w.restaurants} + 1)), 10, 'visit',
  now() - make_interval(days => 1 + (n + k) % 60)
from generate_series(1, ${w.guests}) n, generate_series(1, ${w.pointsPerGuest}) k;

-- Past orders (n from 0), then today's: the first ones served, the last ones still being made.
create temporary table load_orders on commit drop as
select pg_temp.id('p' || r || '-' || n) as id, r, n, (n * ${w.restaurants} + r) % ${w.guests} + 1 as guest,
  (now() at time zone 'America/Toronto')::date - 1 - n / 40 as day, n % 40 + 1 as number,
  now() - make_interval(days => 1 + n / 40) as placed, 'served'::public.order_status as status
from generate_series(1, ${w.restaurants}) r, generate_series(0, ${w.pastOrders - 1}) n
union all
select pg_temp.id('n' || r || '-' || n), r, n, (n * 97 + r) % ${w.guests} + 1,
  (now() at time zone 'America/Toronto')::date, n,
  now() - make_interval(mins => ${w.servedToday + w.activeOrders} - n),
  case when n <= ${w.servedToday} then 'served' else 'preparing' end::public.order_status
from generate_series(1, ${w.restaurants}) r, generate_series(1, ${w.servedToday + w.activeOrders}) n;

insert into public.orders (id, restaurant_id, guest_id, user_id, table_id, table_label, daily_number, local_date,
  status, channel, subtotal_cents, currency, idempotency_key, created_at, updated_at)
select o.id, pg_temp.id('r' || o.r), pg_temp.id('guest' || o.guest), pg_temp.id('guest' || o.guest),
  pg_temp.id('t' || o.r || '-' || (o.n % ${w.tables} + 1)), (o.n % ${w.tables} + 1)::text, o.number, o.day,
  o.status, 'web', 4200, 'CAD', o.id::text, o.placed, o.placed
from load_orders o;

insert into public.order_items (order_id, restaurant_id, item_id, name_snapshot, quantity, unit_price_cents,
  line_total_cents, position)
select o.id, pg_temp.id('r' || o.r), pg_temp.id('i' || o.r || '-' || (o.n % ${w.sections} + 1) || '-' || k),
  'Dish ' || (o.n % ${w.sections} + 1) || '.' || k, 1, 1400, 1400, k
from load_orders o, generate_series(1, 3) k;

insert into public.order_events (order_id, restaurant_id, status, created_at)
select o.id, pg_temp.id('r' || o.r), s.status, o.placed + make_interval(mins => s.step)
from load_orders o,
  (values ('new'::public.order_status, 0), ('accepted', 1), ('preparing', 2), ('ready', 12), ('served', 14))
    as s (status, step)
where o.status = 'served' or s.step <= 2;

insert into private.order_counters (restaurant_id, local_date, last_number)
select pg_temp.id('r' || r), (now() at time zone 'America/Toronto')::date, ${w.servedToday + w.activeOrders}
from generate_series(1, ${w.restaurants}) r;
commit;
vacuum analyze;
`;
}
