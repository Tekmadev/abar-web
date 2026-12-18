-- Demo data for local development and CI. Not loaded on abar-dev (docs/OPEN_QUESTIONS.md, Q29).
--
-- Everything here is fictional: no real people, businesses, phone numbers or emails. Phone
-- numbers use the 555-0100 to 555-0199 range set aside for fiction; emails use example.com.
--
-- Five restaurants, one per canvas theme: Bella Casa (full menu), Verde Kitchen, Harbour, Noir
-- and Petal. A demo owner runs all five. Bella Casa also has staff, tables, QR codes, offers,
-- guests with rewards and points, consent records, automations and a couple of orders.
--
-- Sign-in: the demo accounts have no password. Locally, sign in as owner@example.com with a
-- magic link (the local mail catcher shows it). Demo staff PINs: Maya 4827,
-- Leo 5093, and 4827 for the one person at each other restaurant.

-- Stable ids so links and tests can rely on them.
create function pg_temp.sid(p_name text)
returns uuid
language sql
immutable
as $$ select overlay(overlay(md5('abar-seed:' || p_name) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ---------------------------------------------------------------------------------------------
-- People (auth users)
-- ---------------------------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, phone, email_confirmed_at, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token,
  recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', pg_temp.sid(u.name), 'authenticated', 'authenticated',
  u.email, u.phone, case when u.email is not null then now() end,
  case when u.phone is not null then now() end,
  case when u.email is not null then '{"provider":"email","providers":["email"]}'::jsonb
       else '{"provider":"phone","providers":["phone"]}'::jsonb end,
  jsonb_build_object('first_name', u.first_name), now(), now(), '', '', '', ''
from (values
  ('owner', 'owner@example.com', null, 'Dana'),
  ('manager', 'manager@example.com', null, 'Sam'),
  ('guest_priya', null, '14165550123', 'Priya'),
  ('guest_marco', null, '14165550124', 'Marco'),
  ('guest_aisha', null, '14165550125', 'Aisha')
) as u (name, email, phone, first_name);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
select pg_temp.sid(u.name)::text, pg_temp.sid(u.name),
  jsonb_build_object('sub', pg_temp.sid(u.name)::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from (values ('owner', 'owner@example.com'), ('manager', 'manager@example.com')) as u (name, email);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at)
select pg_temp.sid(u.name)::text, pg_temp.sid(u.name),
  jsonb_build_object('sub', pg_temp.sid(u.name)::text, 'phone', u.phone, 'phone_verified', true),
  'phone', now(), now(), now()
from (values ('guest_priya', '14165550123'), ('guest_marco', '14165550124'),
  ('guest_aisha', '14165550125')) as u (name, phone);

-- ---------------------------------------------------------------------------------------------
-- Restaurants (themes from the "Abar app design" canvas; contrast ratios from the theme engine)
-- ---------------------------------------------------------------------------------------------

insert into public.restaurants (
  id, slug, name, status, timezone, address_line1, city, region, postal_code, country, phone,
  cuisine, theme, hours, ordering_mode, external_order_url, pos_provider, google_review_url,
  settings, created_by
) values
(
  pg_temp.sid('bella-casa'), 'bella-casa', 'Bella Casa', 'live', 'America/Toronto',
  '101 Example Street', 'Toronto', 'ON', 'M5V 0A1', 'CA', '+14165550110', 'Italian',
  '{"colors":{"primary":"#A3162B","onPrimary":"#FFFFFF","primarySoft":"#F9E1E4","headerBg":"#A3162B","onHeader":"#FFFFFF"},"source":"owner_pick"}',
  '[{"day":0,"open":"12:00","close":"21:00"},{"day":2,"open":"11:30","close":"22:00"},{"day":3,"open":"11:30","close":"22:00"},{"day":4,"open":"11:30","close":"22:00"},{"day":5,"open":"11:30","close":"23:00"},{"day":6,"open":"12:00","close":"23:00"}]',
  'abar_screen', null, 'square', 'https://www.example.com/reviews/bella-casa',
  '{"quietHours":{"start":"21:00","end":"09:00"},"defaultExpiryDays":14,"centsPerPoint":10}',
  pg_temp.sid('owner')
),
(
  pg_temp.sid('verde'), 'verde-kitchen', 'Verde Kitchen', 'live', 'America/Toronto',
  '202 Example Avenue', 'Toronto', 'ON', 'M6J 0A2', 'CA', '+14165550111', 'Plant-based',
  '{"colors":{"primary":"#1E6B47","onPrimary":"#FFFFFF","primarySoft":"#E1F0E7","headerBg":"#1E6B47","onHeader":"#FFFFFF"},"source":"logo_ai"}',
  '[{"day":1,"open":"08:00","close":"20:00"},{"day":2,"open":"08:00","close":"20:00"},{"day":3,"open":"08:00","close":"20:00"},{"day":4,"open":"08:00","close":"20:00"},{"day":5,"open":"08:00","close":"20:00"},{"day":6,"open":"09:00","close":"17:00"}]',
  'abar_screen', null, 'clover', null, '{}', pg_temp.sid('owner')
),
(
  pg_temp.sid('harbour'), 'harbour', 'Harbour', 'live', 'America/Halifax',
  '303 Example Wharf', 'Halifax', 'NS', 'B3J 0A3', 'CA', '+19025550112', 'Seafood',
  '{"colors":{"primary":"#1B2A4A","onPrimary":"#FFFFFF","primarySoft":"#E3E8F1","headerBg":"#1B2A4A","onHeader":"#FFFFFF"},"source":"owner_hex"}',
  '[{"day":3,"open":"16:00","close":"22:00"},{"day":4,"open":"16:00","close":"22:00"},{"day":5,"open":"12:00","close":"23:00"},{"day":6,"open":"12:00","close":"23:00"},{"day":0,"open":"12:00","close":"20:00"}]',
  'loyalty_only', 'https://www.example.com/order/harbour', 'toast', null, '{}', pg_temp.sid('owner')
),
(
  pg_temp.sid('noir'), 'noir', 'Noir', 'live', 'America/Toronto',
  '404 Example Boulevard', 'Montreal', 'QC', 'H2X 0A4', 'CA', '+15145550113', 'Steakhouse and bar',
  '{"colors":{"primary":"#D4AF5A","onPrimary":"#1F1B16","primarySoft":"#F6EDD6","headerBg":"#141210","onHeader":"#E9CF8E"},"source":"owner_pick"}',
  '[{"day":2,"open":"17:00","close":"23:30"},{"day":3,"open":"17:00","close":"23:30"},{"day":4,"open":"17:00","close":"23:30"},{"day":5,"open":"17:00","close":"01:00"},{"day":6,"open":"17:00","close":"01:00"}]',
  'abar_screen_printer', null, 'lightspeed', null, '{}', pg_temp.sid('owner')
),
(
  pg_temp.sid('petal'), 'petal', 'Petal', 'live', 'America/Vancouver',
  '505 Example Lane', 'Vancouver', 'BC', 'V6B 0A5', 'CA', '+16045550114', 'Bakery and cafe',
  '{"colors":{"primary":"#B23A62","onPrimary":"#FFFFFF","primarySoft":"#FBE6EC","headerBg":"#F8D7DE","onHeader":"#1F1B16"},"source":"logo_ai"}',
  '[{"day":1,"open":"07:00","close":"16:00"},{"day":2,"open":"07:00","close":"16:00"},{"day":3,"open":"07:00","close":"16:00"},{"day":4,"open":"07:00","close":"16:00"},{"day":5,"open":"07:00","close":"16:00"},{"day":6,"open":"08:00","close":"15:00"},{"day":0,"open":"08:00","close":"15:00"}]',
  'abar_screen', null, 'none', null, '{}', pg_temp.sid('owner')
);

-- Noir's whole page is black and gold (demoThemes.noir.page in packages/shared).
update public.restaurants
set page_theme = '{"scheme":"dark","bg":"#141210","surface":"#211E1A","sunken":"#0B0A09","ink":"#F5EFE6","muted":"#B3AA9E","line":"#3A342C","primarySoft":"#3A3020"}'
where id = pg_temp.sid('noir');

insert into public.restaurant_members (restaurant_id, user_id, role)
select pg_temp.sid(r), pg_temp.sid('owner'), 'owner'
from unnest(array['bella-casa', 'verde', 'harbour', 'noir', 'petal']) r;

insert into public.restaurant_members (restaurant_id, user_id, role)
values (pg_temp.sid('bella-casa'), pg_temp.sid('manager'), 'manager');

-- ---------------------------------------------------------------------------------------------
-- Staff, tables and QR codes
-- ---------------------------------------------------------------------------------------------

insert into public.staff (id, restaurant_id, display_name, pin_hash)
select pg_temp.sid('staff:' || s.r || ':' || s.name), pg_temp.sid(s.r), s.name,
  extensions.crypt(s.pin, extensions.gen_salt('bf', 8))
from (values ('bella-casa', 'Maya', '4827'), ('bella-casa', 'Leo', '5093'),
  ('verde', 'Noor', '4827'), ('harbour', 'Finn', '4827'), ('noir', 'Camille', '4827'),
  ('petal', 'Hana', '4827')) as s (r, name, pin);

-- Bella Casa: tables 1 to 12 and three patio tables; the others have six tables each.
insert into public.dining_tables (id, restaurant_id, label, position)
select pg_temp.sid('table:bella-casa:' || n), pg_temp.sid('bella-casa'), n::text, n
from generate_series(1, 12) n
union all
select pg_temp.sid('table:bella-casa:Patio ' || n), pg_temp.sid('bella-casa'), 'Patio ' || n, 100 + n
from generate_series(1, 3) n
union all
select pg_temp.sid('table:' || r || ':' || n), pg_temp.sid(r), n::text, n
from unnest(array['verde', 'harbour', 'noir', 'petal']) r, generate_series(1, 6) n;

-- One QR code per table, with readable fixed codes for the demo, plus a counter code each.
insert into public.qr_codes (code, restaurant_id, table_id, kind)
select upper(substr(translate(encode(extensions.digest('qr:' || t.id::text, 'sha256'), 'hex'),
  '01abcdef', '23456789'), 1, 8)), t.restaurant_id, t.id, 'table'
from public.dining_tables t;

insert into public.qr_codes (code, restaurant_id, kind) values
  ('BCASA234', pg_temp.sid('bella-casa'), 'counter'),
  ('VERDE234', pg_temp.sid('verde'), 'counter'),
  ('HARB2345', pg_temp.sid('harbour'), 'flyer'),
  ('N2AR3456', pg_temp.sid('noir'), 'counter'),
  ('PETA2345', pg_temp.sid('petal'), 'counter');

-- ---------------------------------------------------------------------------------------------
-- Menus
-- ---------------------------------------------------------------------------------------------
-- pg_temp.item() adds an item with its tags. Tags read like 'gluten,dairy:may_contain,vegan';
-- the status defaults to contains, and a trailing ? marks a tag the AI suggested that the owner
-- has not confirmed yet (diners see "Ask staff" for that item's allergens).

create function pg_temp.menu(p_restaurant text, p_name text)
returns uuid
language sql
as $$
  insert into public.menus (id, restaurant_id, name, status, version, published_at, published_by)
  values (pg_temp.sid('menu:' || p_restaurant || ':' || p_name), pg_temp.sid(p_restaurant), p_name,
    'published', 1, now(), pg_temp.sid('owner'))
  returning id
$$;

create function pg_temp.section(
  p_restaurant text, p_menu text, p_name text, p_position int, p_description text default null,
  p_availability text default null
)
returns uuid
language sql
as $$
  insert into public.menu_sections (id, menu_id, restaurant_id, name, description, position,
    availability_id)
  values (pg_temp.sid('section:' || p_restaurant || ':' || p_name),
    pg_temp.sid('menu:' || p_restaurant || ':' || p_menu), pg_temp.sid(p_restaurant), p_name,
    p_description, p_position,
    case when p_availability is not null then pg_temp.sid('window:' || p_restaurant || ':' || p_availability) end)
  returning id
$$;

create function pg_temp.item(
  p_restaurant text, p_section text, p_position int, p_name text, p_description text,
  p_price_cents int, p_tags text default '', p_badges text[] default '{}'
)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := pg_temp.sid('item:' || p_restaurant || ':' || p_name);
  v_tag text;
  v_code text;
  v_status text;
  v_confirmed boolean;
begin
  insert into public.menu_items (id, section_id, restaurant_id, name, description, base_price_cents,
    position, badges)
  values (v_id, pg_temp.sid('section:' || p_restaurant || ':' || p_section), pg_temp.sid(p_restaurant),
    p_name, p_description, p_price_cents, p_position, p_badges);

  foreach v_tag in array string_to_array(nullif(p_tags, ''), ',') loop
    v_tag := btrim(v_tag);
    v_confirmed := right(v_tag, 1) <> '?';
    v_tag := rtrim(v_tag, '?');
    v_code := split_part(v_tag, ':', 1);
    v_status := coalesce(nullif(split_part(v_tag, ':', 2), ''), 'contains');
    insert into public.item_tags (item_id, tag_code, restaurant_id, status, source, confirmed_by,
      confirmed_at)
    values (v_id, v_code, pg_temp.sid(p_restaurant), v_status::public.tag_status,
      case when v_confirmed then 'owner' else 'ai' end::public.tag_source,
      case when v_confirmed then pg_temp.sid('owner') end,
      case when v_confirmed then now() end);
  end loop;
  return v_id;
end;
$$;

-- Add an item's default variant first: each statement commits on its own, and an item with
-- variants must always have exactly one default.
create function pg_temp.variant(
  p_restaurant text, p_item text, p_name text, p_price_cents int, p_position int,
  p_default boolean default false
)
returns void
language sql
as $$
  insert into public.item_variants (id, item_id, restaurant_id, name, price_cents, position, is_default)
  values (pg_temp.sid('variant:' || p_restaurant || ':' || p_item || ':' || p_name),
    pg_temp.sid('item:' || p_restaurant || ':' || p_item), pg_temp.sid(p_restaurant), p_name,
    p_price_cents, p_position, p_default)
$$;

create function pg_temp.modifier_group(
  p_restaurant text, p_name text, p_min int, p_max int, p_free int, p_options text[]
)
returns void
language plpgsql
as $$
declare
  v_option text;
  v_position int := 0;
begin
  insert into public.modifier_groups (id, restaurant_id, name, min_select, max_select, free_quantity)
  values (pg_temp.sid('group:' || p_restaurant || ':' || p_name), pg_temp.sid(p_restaurant), p_name,
    p_min, p_max, p_free);
  -- Options read 'Name|price delta in cents|default'.
  foreach v_option in array p_options loop
    v_position := v_position + 1;
    insert into public.modifier_options (id, group_id, restaurant_id, name, price_delta_cents,
      is_default, position)
    values (pg_temp.sid('option:' || p_restaurant || ':' || p_name || ':' || split_part(v_option, '|', 1)),
      pg_temp.sid('group:' || p_restaurant || ':' || p_name), pg_temp.sid(p_restaurant),
      split_part(v_option, '|', 1), coalesce(nullif(split_part(v_option, '|', 2), '')::int, 0),
      split_part(v_option, '|', 3) = 'default', v_position);
  end loop;
end;
$$;

create function pg_temp.use_group(p_restaurant text, p_item text, p_group text, p_position int default 0)
returns void
language sql
as $$
  insert into public.item_modifier_groups (item_id, group_id, restaurant_id, position)
  values (pg_temp.sid('item:' || p_restaurant || ':' || p_item),
    pg_temp.sid('group:' || p_restaurant || ':' || p_group), pg_temp.sid(p_restaurant), p_position)
$$;

-- Availability windows (0 is Sunday).
insert into public.availability_windows (id, restaurant_id, name, days, start_time, end_time) values
  (pg_temp.sid('window:bella-casa:Lunch'), pg_temp.sid('bella-casa'), 'Weekday lunch',
    array[2, 3, 4, 5]::smallint[], '11:30', '15:00'),
  (pg_temp.sid('window:petal:Breakfast'), pg_temp.sid('petal'), 'Breakfast',
    array[0, 1, 2, 3, 4, 5, 6]::smallint[], '07:00', '11:00'),
  (pg_temp.sid('window:noir:Late'), pg_temp.sid('noir'), 'Late night',
    array[5, 6]::smallint[], '22:00', '01:00');

-- Bella Casa: the full menu -------------------------------------------------------------------

select pg_temp.menu('bella-casa', 'Menu');
select pg_temp.section('bella-casa', 'Menu', 'Antipasti', 1, 'To share, or not.');
select pg_temp.section('bella-casa', 'Menu', 'Insalate', 2);
select pg_temp.section('bella-casa', 'Menu', 'Pasta', 3, 'Made in house every morning. Half portions available.');
select pg_temp.section('bella-casa', 'Menu', 'Pizze', 4, 'Wood-fired, 12 inch.');
select pg_temp.section('bella-casa', 'Menu', 'Secondi', 5);
select pg_temp.section('bella-casa', 'Menu', 'Pranzo', 6, 'Weekday lunch specials.', 'Lunch');
select pg_temp.section('bella-casa', 'Menu', 'Dolci', 7);
select pg_temp.section('bella-casa', 'Menu', 'Bevande', 8);

select pg_temp.modifier_group('bella-casa', 'Add a protein', 0, 2, 0,
  array['Grilled chicken|600', 'Garlic shrimp|800']);
select pg_temp.modifier_group('bella-casa', 'Swap your pasta', 0, 1, 0,
  array['Gluten-free penne|300']);
select pg_temp.modifier_group('bella-casa', 'Choose a crust', 1, 1, 0,
  array['Classic||default', 'Gluten-free crust|400']);
select pg_temp.modifier_group('bella-casa', 'Extra toppings', 0, 4, 1,
  array['Extra mozzarella|250', 'Mushrooms|200', 'Black olives|200', 'Fresh basil|0', 'Chili oil|0']);
select pg_temp.modifier_group('bella-casa', 'How would you like it cooked?', 1, 1, 0,
  array['Rare', 'Medium rare||default', 'Medium', 'Medium well', 'Well done']);
select pg_temp.modifier_group('bella-casa', 'Milk', 1, 1, 0,
  array['Whole milk||default', 'Oat milk|75', 'No milk|0']);

select pg_temp.item('bella-casa', 'Antipasti', 1, 'Bruschetta al pomodoro',
  'Grilled bread, marinated tomatoes, garlic and basil.', 1100,
  'gluten,wheat,vegetarian,vegan');
select pg_temp.item('bella-casa', 'Antipasti', 2, 'Calamari fritti',
  'Crispy squid, lemon and garlic aioli.', 1600,
  'gluten,wheat,shellfish,egg', array['popular']);
select pg_temp.item('bella-casa', 'Antipasti', 3, 'Burrata',
  'Creamy burrata, heirloom tomatoes, olive oil and sea salt.', 1700,
  'dairy,vegetarian,gluten_free');
select pg_temp.item('bella-casa', 'Antipasti', 4, 'Arancini',
  'Three crispy risotto balls with mozzarella and tomato sauce.', 1300,
  'dairy,egg,gluten,wheat,vegetarian');

select pg_temp.item('bella-casa', 'Insalate', 1, 'Caesar',
  'Romaine, parmigiano, croutons and anchovy dressing.', 1400,
  'dairy,egg,fish,gluten,wheat,mustard');
select pg_temp.use_group('bella-casa', 'Caesar', 'Add a protein');
select pg_temp.item('bella-casa', 'Insalate', 2, 'Insalata verde',
  'Mixed greens, cucumber, fennel and lemon vinaigrette.', 1100,
  'vegan,vegetarian,gluten_free,dairy_free');
select pg_temp.use_group('bella-casa', 'Insalata verde', 'Add a protein');

select pg_temp.item('bella-casa', 'Pasta', 1, 'Spaghetti al pomodoro',
  'San Marzano tomatoes, garlic, basil and olive oil.', null,
  'gluten,wheat,egg,vegetarian');
select pg_temp.variant('bella-casa', 'Spaghetti al pomodoro', 'Full', 1900, 2, true);
select pg_temp.variant('bella-casa', 'Spaghetti al pomodoro', 'Half', 1300, 1);
select pg_temp.use_group('bella-casa', 'Spaghetti al pomodoro', 'Swap your pasta');
select pg_temp.item('bella-casa', 'Pasta', 2, 'Fettuccine Alfredo',
  'Butter, cream and parmigiano.', null,
  'gluten,wheat,egg,dairy,vegetarian');
select pg_temp.variant('bella-casa', 'Fettuccine Alfredo', 'Full', 2100, 2, true);
select pg_temp.variant('bella-casa', 'Fettuccine Alfredo', 'Half', 1400, 1);
select pg_temp.use_group('bella-casa', 'Fettuccine Alfredo', 'Add a protein');
select pg_temp.item('bella-casa', 'Pasta', 3, 'Penne all''arrabbiata',
  'Tomato, garlic and Calabrian chili.', null,
  'gluten,wheat,vegan,vegetarian,spicy', array['spicy_level_2']);
select pg_temp.variant('bella-casa', 'Penne all''arrabbiata', 'Full', 1900, 2, true);
select pg_temp.variant('bella-casa', 'Penne all''arrabbiata', 'Half', 1300, 1);
select pg_temp.use_group('bella-casa', 'Penne all''arrabbiata', 'Swap your pasta');
select pg_temp.item('bella-casa', 'Pasta', 4, 'Lasagna al forno',
  'Beef and pork ragu, bechamel and parmigiano.', 2300,
  'gluten,wheat,egg,dairy', array['popular']);
select pg_temp.item('bella-casa', 'Pasta', 5, 'Gnocchi al pesto',
  'Potato gnocchi, basil pesto and pine nuts.', 2000,
  'gluten,wheat,dairy,tree_nut,vegetarian,peanut:may_contain?', array['new']);

select pg_temp.item('bella-casa', 'Pizze', 1, 'Margherita',
  'Tomato, fior di latte and basil.', 1800,
  'gluten,wheat,dairy,vegetarian', array['popular']);
select pg_temp.item('bella-casa', 'Pizze', 2, 'Diavola',
  'Tomato, mozzarella, spicy salami and chili oil.', 2100,
  'gluten,wheat,dairy,spicy', array['spicy_level_2', 'chef_pick']);
select pg_temp.item('bella-casa', 'Pizze', 3, 'Funghi',
  'Roasted mushrooms, mozzarella, thyme and garlic.', 2000,
  'gluten,wheat,vegetarian,dairy?');
select pg_temp.item('bella-casa', 'Pizze', 4, 'Quattro formaggi',
  'Mozzarella, gorgonzola, fontina and parmigiano.', 2200,
  'gluten,wheat,dairy,vegetarian');
select pg_temp.use_group('bella-casa', p.name, g.name, g.position)
from (values ('Margherita'), ('Diavola'), ('Funghi'), ('Quattro formaggi')) as p (name),
  (values ('Choose a crust', 1), ('Extra toppings', 2)) as g (name, position);

select pg_temp.item('bella-casa', 'Secondi', 1, 'Pollo alla parmigiana',
  'Breaded chicken, tomato sauce and mozzarella, with spaghetti.', 2600,
  'gluten,wheat,egg,dairy');
select pg_temp.item('bella-casa', 'Secondi', 2, 'Salmone',
  'Seared salmon, lemon caper butter and roasted potatoes.', 2900,
  'fish,dairy,gluten_free');
select pg_temp.item('bella-casa', 'Secondi', 3, 'Bistecca',
  '10 oz striploin, rosemary potatoes and salsa verde.', 3900,
  'gluten_free,dairy_free,mustard:may_contain', array['chef_pick']);
select pg_temp.use_group('bella-casa', 'Bistecca', 'How would you like it cooked?');

select pg_temp.item('bella-casa', 'Pranzo', 1, 'Panino caprese',
  'Focaccia, tomato, fior di latte and basil, with a side salad.', 1500,
  'gluten,wheat,dairy,vegetarian');
select pg_temp.item('bella-casa', 'Pranzo', 2, 'Pasta del giorno',
  'Ask your server about today''s pasta.', 1600,
  'gluten:ask_staff,egg:ask_staff,dairy:ask_staff');

select pg_temp.item('bella-casa', 'Dolci', 1, 'Tiramisu',
  'Espresso-soaked ladyfingers, mascarpone and cocoa.', 1000,
  'dairy,egg,gluten,wheat,vegetarian', array['popular']);
select pg_temp.item('bella-casa', 'Dolci', 2, 'Panna cotta',
  'Vanilla cream with berry compote.', 900,
  'dairy,gluten_free,vegetarian');
select pg_temp.item('bella-casa', 'Dolci', 3, 'Cannoli',
  'Two crisp shells filled with sweet ricotta and pistachio.', 900,
  'dairy,gluten,wheat,tree_nut,vegetarian');

select pg_temp.item('bella-casa', 'Bevande', 1, 'San Pellegrino', 'Sparkling mineral water, 500 ml.', 400,
  'vegan,vegetarian,gluten_free,dairy_free');
select pg_temp.item('bella-casa', 'Bevande', 2, 'Espresso', null, 350,
  'vegan,vegetarian,gluten_free,dairy_free');
select pg_temp.item('bella-casa', 'Bevande', 3, 'Cappuccino', null, 500, 'dairy:may_contain,vegetarian');
select pg_temp.use_group('bella-casa', 'Cappuccino', 'Milk');

-- Verde Kitchen ----------------------------------------------------------------------------------

select pg_temp.menu('verde', 'Menu');
select pg_temp.section('verde', 'Menu', 'Bowls', 1);
select pg_temp.section('verde', 'Menu', 'Toasts', 2);
select pg_temp.section('verde', 'Menu', 'Drinks', 3);
select pg_temp.modifier_group('verde', 'Add to your bowl', 0, 3, 0,
  array['Avocado|250', 'Crispy tofu|300', 'Tahini drizzle|100']);

select pg_temp.item('verde', 'Bowls', 1, 'Green goddess bowl',
  'Quinoa, kale, edamame, cucumber and green goddess dressing.', 1600,
  'vegan,vegetarian,gluten_free,soy,sesame', array['popular']);
select pg_temp.item('verde', 'Bowls', 2, 'Falafel bowl',
  'Falafel, hummus, tabbouleh, pickled onion and tahini.', 1500,
  'vegan,vegetarian,sesame,gluten:may_contain,wheat:may_contain');
select pg_temp.item('verde', 'Bowls', 3, 'Peanut noodle bowl',
  'Rice noodles, crunchy vegetables and spicy peanut sauce.', 1700,
  'vegan,vegetarian,peanut,soy,sesame,spicy', array['spicy_level_1']);
select pg_temp.use_group('verde', b.name, 'Add to your bowl')
from (values ('Green goddess bowl'), ('Falafel bowl'), ('Peanut noodle bowl')) as b (name);
select pg_temp.item('verde', 'Toasts', 1, 'Avocado toast',
  'Sourdough, smashed avocado, chili flakes and lemon.', 1200,
  'vegan,vegetarian,gluten,wheat');
select pg_temp.item('verde', 'Toasts', 2, 'Mushroom toast',
  'Garlic mushrooms, cashew cream and thyme on rye.', 1300,
  'vegan,vegetarian,gluten,wheat,tree_nut');
select pg_temp.item('verde', 'Drinks', 1, 'Green smoothie', 'Spinach, banana, mango and oat milk.', 800,
  'vegan,vegetarian,gluten:may_contain?');
select pg_temp.item('verde', 'Drinks', 2, 'Turmeric latte', 'With oat milk.', 600,
  'vegan,vegetarian,dairy_free');

-- Harbour (loyalty-only: orders go through its own ordering site) --------------------------------

select pg_temp.menu('harbour', 'Menu');
select pg_temp.section('harbour', 'Menu', 'Raw bar', 1);
select pg_temp.section('harbour', 'Menu', 'Mains', 2);
select pg_temp.section('harbour', 'Menu', 'Sides', 3);
select pg_temp.item('harbour', 'Raw bar', 1, 'Oysters', 'Nova Scotia oysters, mignonette and lemon.', null,
  'shellfish,gluten_free,dairy_free');
select pg_temp.variant('harbour', 'Oysters', 'Half dozen', 1800, 1, true);
select pg_temp.variant('harbour', 'Oysters', 'Dozen', 3400, 2);
select pg_temp.item('harbour', 'Mains', 1, 'Lobster roll',
  'Chilled lobster, lemon mayo and chives on a buttered bun.', 2800,
  'shellfish,egg,dairy,gluten,wheat', array['popular']);
select pg_temp.item('harbour', 'Mains', 2, 'Fish and chips', 'Beer-battered haddock, fries and tartar sauce.', null,
  'fish,gluten,wheat,egg');
select pg_temp.variant('harbour', 'Fish and chips', 'One piece', 1800, 1, true);
select pg_temp.variant('harbour', 'Fish and chips', 'Two pieces', 2400, 2);
select pg_temp.item('harbour', 'Mains', 3, 'Seafood chowder', 'Haddock, scallops, clams and potato.', null,
  'fish,shellfish,dairy,gluten:may_contain');
select pg_temp.variant('harbour', 'Seafood chowder', 'Cup', 900, 1, true);
select pg_temp.variant('harbour', 'Seafood chowder', 'Bowl', 1400, 2);
select pg_temp.item('harbour', 'Sides', 1, 'Kale salad', 'Kale, apple, toasted seeds and maple vinaigrette.', 900,
  'vegan,vegetarian,gluten_free');
select pg_temp.item('harbour', 'Sides', 2, 'Fries', 'Hand-cut, sea salt.', 600,
  'vegan,vegetarian,fish:may_contain,shellfish:may_contain');

-- Noir -----------------------------------------------------------------------------------------

select pg_temp.menu('noir', 'Menu');
select pg_temp.section('noir', 'Menu', 'To start', 1);
select pg_temp.section('noir', 'Menu', 'From the grill', 2);
select pg_temp.section('noir', 'Menu', 'Late', 3, 'Friday and Saturday after 10 PM.', 'Late');
select pg_temp.section('noir', 'Menu', 'Dessert', 4);
select pg_temp.modifier_group('noir', 'Doneness', 1, 1, 0,
  array['Rare', 'Medium rare||default', 'Medium', 'Well done']);
select pg_temp.modifier_group('noir', 'Sauce', 0, 2, 1,
  array['Peppercorn|300', 'Bearnaise|300', 'Chimichurri|300']);
select pg_temp.item('noir', 'To start', 1, 'Beef tartare', 'Hand-cut beef, egg yolk, capers, Dijon and crostini.', 2400,
  'egg,mustard,gluten,wheat', array['chef_pick']);
select pg_temp.item('noir', 'To start', 2, 'Shrimp cocktail', 'Poached shrimp and horseradish cocktail sauce.', 2200,
  'shellfish,gluten_free,dairy_free');
select pg_temp.item('noir', 'From the grill', 1, 'Steak frites', '8 oz hanger steak, fries and herb butter.', 4200,
  'dairy,gluten_free', array['popular']);
select pg_temp.item('noir', 'From the grill', 2, 'Ribeye', '14 oz dry-aged ribeye.', 6800, 'gluten_free,dairy_free');
select pg_temp.use_group('noir', s.item, s.grp, s.position)
from (values ('Steak frites', 'Doneness', 1), ('Steak frites', 'Sauce', 2), ('Ribeye', 'Doneness', 1),
  ('Ribeye', 'Sauce', 2)) as s (item, grp, position);
select pg_temp.item('noir', 'Late', 1, 'Smash burger', 'Two patties, cheddar, pickles and Noir sauce.', 1900,
  'gluten,wheat,dairy,egg,mustard,sesame');
select pg_temp.item('noir', 'Dessert', 1, 'Creme brulee', 'Vanilla bean custard and burnt sugar.', 1200,
  'dairy,egg,gluten_free,vegetarian');
select pg_temp.item('noir', 'Dessert', 2, 'Chocolate torte', 'Flourless dark chocolate torte.', 1300,
  'egg,dairy,gluten_free,vegetarian,tree_nut:may_contain?');

-- Petal ----------------------------------------------------------------------------------------

select pg_temp.menu('petal', 'Menu');
select pg_temp.section('petal', 'Menu', 'Breakfast', 1, 'Until 11 AM.', 'Breakfast');
select pg_temp.section('petal', 'Menu', 'Pastries', 2);
select pg_temp.section('petal', 'Menu', 'Coffee and tea', 3);
select pg_temp.modifier_group('petal', 'Milk choice', 1, 1, 0,
  array['Whole milk||default', 'Oat milk|75', 'Soy milk|75', 'Almond milk|75']);
select pg_temp.modifier_group('petal', 'Size', 1, 1, 0, array['Small||default', 'Large|100']);
select pg_temp.item('petal', 'Breakfast', 1, 'Egg sandwich', 'Soft scrambled egg, cheddar and chives on a brioche bun.', 900,
  'egg,dairy,gluten,wheat,vegetarian');
select pg_temp.item('petal', 'Breakfast', 2, 'Yogurt parfait', 'Greek yogurt, granola and berries.', 750,
  'dairy,gluten:may_contain,tree_nut:may_contain,vegetarian');
select pg_temp.item('petal', 'Pastries', 1, 'Butter croissant', null, 450,
  'gluten,wheat,dairy,egg,vegetarian', array['popular']);
select pg_temp.item('petal', 'Pastries', 2, 'Almond croissant', null, 600,
  'gluten,wheat,dairy,egg,tree_nut,vegetarian');
select pg_temp.item('petal', 'Pastries', 3, 'Lemon tart', null, 700, 'gluten,wheat,dairy,egg,vegetarian');
select pg_temp.item('petal', 'Pastries', 4, 'Vegan banana bread', null, 450,
  'vegan,vegetarian,gluten,wheat,tree_nut:may_contain', array['new']);
select pg_temp.item('petal', 'Coffee and tea', 1, 'Latte', null, 550, 'dairy:may_contain,vegetarian');
select pg_temp.item('petal', 'Coffee and tea', 2, 'Matcha latte', null, 600, 'dairy:may_contain,vegetarian');
select pg_temp.item('petal', 'Coffee and tea', 3, 'Rose black tea', null, 400, 'vegan,vegetarian');
select pg_temp.use_group('petal', d.item, d.grp, d.position)
from (values ('Latte', 'Milk choice', 1), ('Latte', 'Size', 2), ('Matcha latte', 'Milk choice', 1),
  ('Matcha latte', 'Size', 2), ('Rose black tea', 'Size', 1)) as d (item, grp, position);

-- ---------------------------------------------------------------------------------------------
-- Offers and automations
-- ---------------------------------------------------------------------------------------------

insert into public.offers (id, restaurant_id, kind, title, reward_description, reward_item_id,
  min_spend_cents, dine_in_only, valid_days, expiry_days) values
  (pg_temp.sid('offer:bella-casa:welcome'), pg_temp.sid('bella-casa'), 'welcome',
    'Welcome to Bella Casa', 'A free tiramisu with your first meal.', pg_temp.sid('item:bella-casa:Tiramisu'),
    2000, true, null, 14),
  (pg_temp.sid('offer:bella-casa:birthday'), pg_temp.sid('bella-casa'), 'birthday',
    'Happy birthday', 'A free dessert in your birthday week.', null, null, true, null, 14),
  (pg_temp.sid('offer:bella-casa:winback'), pg_temp.sid('bella-casa'), 'winback',
    'We miss you', '15% off your next dinner, Tuesday to Thursday.', null, 3000, true,
    array[2, 3, 4]::smallint[], 21),
  (pg_temp.sid('offer:verde:welcome'), pg_temp.sid('verde'), 'welcome',
    'Welcome to Verde', 'A free smoothie with any bowl.', pg_temp.sid('item:verde:Green smoothie'),
    null, false, null, 14),
  (pg_temp.sid('offer:harbour:welcome'), pg_temp.sid('harbour'), 'welcome',
    'Welcome aboard', 'A free cup of chowder with any main.', null, null, true, null, 30),
  (pg_temp.sid('offer:noir:welcome'), pg_temp.sid('noir'), 'welcome',
    'Bienvenue', 'A free dessert with any steak.', null, 4000, true, null, 14),
  (pg_temp.sid('offer:petal:welcome'), pg_temp.sid('petal'), 'welcome',
    'Welcome to Petal', 'A free croissant with any coffee.', pg_temp.sid('item:petal:Butter croissant'),
    null, false, null, 7);

update public.offers set valid_start_time = '11:30', valid_end_time = '15:00'
where id = pg_temp.sid('offer:bella-casa:winback');

-- What Bella Casa's guests can get with their points: $1 is 10 points.
insert into public.offers (id, restaurant_id, kind, title, reward_description, reward_item_id,
  points_price, min_spend_cents, dine_in_only, valid_days, expiry_days) values
  (pg_temp.sid('offer:bella-casa:points-coffee'), pg_temp.sid('bella-casa'), 'custom',
    'Free espresso', '', null, 400, null, false, null, 30),
  (pg_temp.sid('offer:bella-casa:points-tiramisu'), pg_temp.sid('bella-casa'), 'custom',
    'Free tiramisu', 'Made here every morning.', pg_temp.sid('item:bella-casa:Tiramisu'),
    1000, null, false, null, 30),
  (pg_temp.sid('offer:bella-casa:points-pizza'), pg_temp.sid('bella-casa'), 'custom',
    'Any pizza, on us', 'Pick any pizza on the menu.', null, 2500, 3000, true,
    array[1, 2, 3, 4]::smallint[], 14);

insert into public.automations (restaurant_id, kind, enabled, config) values
  (pg_temp.sid('bella-casa'), 'welcome', true, '{}'),
  (pg_temp.sid('bella-casa'), 'expiry_reminder', true, '{"daysBefore":7}'),
  (pg_temp.sid('bella-casa'), 'birthday', true, jsonb_build_object('daysBefore', 7, 'offerId', pg_temp.sid('offer:bella-casa:birthday'))),
  (pg_temp.sid('bella-casa'), 'winback', false, jsonb_build_object('daysSinceVisit', 30, 'offerId', pg_temp.sid('offer:bella-casa:winback'))),
  (pg_temp.sid('bella-casa'), 'rating_request', true, '{"delayMinutes":75}');

-- ---------------------------------------------------------------------------------------------
-- Guests at Bella Casa: Priya (new, active reward), Marco (regular), Aisha (lapsed)
-- ---------------------------------------------------------------------------------------------

insert into public.guests (id, user_id, first_name, phone_e164, birthday_month, birthday_day,
  dietary_prefs, locale) values
  (pg_temp.sid('guest:priya'), pg_temp.sid('guest_priya'), 'Priya', '+14165550123', 3, 14,
    array['vegetarian'], 'en'),
  (pg_temp.sid('guest:marco'), pg_temp.sid('guest_marco'), 'Marco', '+14165550124', null, null,
    '{}', 'en'),
  (pg_temp.sid('guest:aisha'), pg_temp.sid('guest_aisha'), 'Aisha', '+14165550125', 11, 2,
    array['halal', 'peanut'], 'en');

insert into public.guest_restaurants (guest_id, restaurant_id, first_seen_at, last_visit_at,
  visit_count, source_qr_code)
select pg_temp.sid('guest:' || g.name), pg_temp.sid('bella-casa'), now() - g.first_seen,
  now() - g.last_visit, g.visits, 'BCASA234'
from (values ('priya', interval '2 days', interval '2 days', 1),
  ('marco', interval '120 days', interval '6 days', 9),
  ('aisha', interval '200 days', interval '45 days', 3)) as g (name, first_seen, last_visit, visits);

insert into public.consents (guest_id, restaurant_id, channel, granted, wording_version,
  wording_text_hash, source, created_at)
select pg_temp.sid('guest:' || c.name), pg_temp.sid('bella-casa'), 'sms', c.granted, 'claim-2026-12',
  encode(extensions.digest('demo consent wording claim-2026-12', 'sha256'), 'hex'), c.source::public.consent_source,
  now() - c.age
from (values ('priya', true, 'web_claim', interval '2 days'),
  ('marco', true, 'web_claim', interval '120 days'),
  ('aisha', true, 'web_claim', interval '200 days'),
  ('aisha', false, 'sms_stop', interval '50 days')) as c (name, granted, source, age);

insert into public.rewards (offer_id, guest_id, restaurant_id, code, status, issued_at, expires_at,
  redeemed_at, redeemed_by_staff_id, rules_snapshot)
select pg_temp.sid('offer:bella-casa:welcome'), pg_temp.sid('guest:' || r.name), pg_temp.sid('bella-casa'),
  r.code, r.status::public.reward_status, now() - r.issued, now() - r.issued + interval '14 days',
  case when r.status = 'redeemed' then now() - r.issued + interval '3 days' end,
  case when r.status = 'redeemed' then pg_temp.sid('staff:bella-casa:Maya') end,
  '{"kind":"welcome","minSpendCents":2000,"dineInOnly":true,"validDays":null,"validTime":null,"expiryDays":14}'
from (values ('priya', 'K7M3QP', 'active', interval '2 days'),
  ('marco', 'H4TZ9W', 'redeemed', interval '120 days'),
  ('aisha', 'R8XN2D', 'expired', interval '200 days')) as r (name, code, status, issued);

insert into public.points_ledger (guest_id, restaurant_id, delta, reason, created_by, created_at)
select pg_temp.sid('guest:' || p.name), pg_temp.sid('bella-casa'), p.delta, p.reason::public.points_reason,
  pg_temp.sid('owner'), now() - p.age
from (values ('priya', 427, 'order', interval '2 days'),
  ('marco', 1800, 'order', interval '6 days'),
  ('marco', -1000, 'redeem', interval '5 days'),
  ('aisha', 650, 'order', interval '45 days')) as p (name, delta, reason, age);

-- ---------------------------------------------------------------------------------------------
-- Two orders today at Bella Casa (table 12), one still new and one being prepared
-- ---------------------------------------------------------------------------------------------

insert into public.orders (id, restaurant_id, guest_id, user_id, table_id, table_label, channel,
  notes, subtotal_cents, currency, idempotency_key)
values
  (pg_temp.sid('order:1'), pg_temp.sid('bella-casa'), pg_temp.sid('guest:priya'), pg_temp.sid('guest_priya'),
    pg_temp.sid('table:bella-casa:12'), '12', 'web', 'No basil on the pizza, please.', 4275, 'CAD',
    'seed-order-0001'),
  (pg_temp.sid('order:2'), pg_temp.sid('bella-casa'), pg_temp.sid('guest:marco'), pg_temp.sid('guest_marco'),
    pg_temp.sid('table:bella-casa:4'), '4', 'app', null, 3900, 'CAD', 'seed-order-0002');

-- Snapshots as the place-order function writes them (see OrderLineRecord in the shared schemas).
create function pg_temp.mod(p_restaurant text, p_group text, p_option text, p_free boolean default false)
returns jsonb
language sql
as $$
  select jsonb_build_object('group_id', g.id, 'group', g.name, 'option_id', o.id, 'name', o.name,
    'price_delta_cents', o.price_delta_cents, 'free', p_free)
  from public.modifier_options o
  join public.modifier_groups g on g.id = o.group_id
  where o.id = pg_temp.sid('option:' || p_restaurant || ':' || p_group || ':' || p_option)
$$;

create function pg_temp.var(p_restaurant text, p_item text, p_name text)
returns jsonb
language sql
as $$
  select jsonb_build_object('id', v.id, 'name', v.name, 'price_cents', v.price_cents)
  from public.item_variants v
  where v.id = pg_temp.sid('variant:' || p_restaurant || ':' || p_item || ':' || p_name)
$$;

-- The Margherita's mushrooms are the group's one free topping.
insert into public.order_items (order_id, restaurant_id, item_id, name_snapshot, variant_snapshot,
  modifiers_snapshot, quantity, unit_price_cents, line_total_cents, notes, position)
values
  (pg_temp.sid('order:1'), pg_temp.sid('bella-casa'), pg_temp.sid('item:bella-casa:Margherita'), 'Margherita',
    null, jsonb_build_array(pg_temp.mod('bella-casa', 'Choose a crust', 'Classic'),
      pg_temp.mod('bella-casa', 'Extra toppings', 'Mushrooms', true)),
    1, 1800, 1800, null, 1),
  (pg_temp.sid('order:1'), pg_temp.sid('bella-casa'), pg_temp.sid('item:bella-casa:Spaghetti al pomodoro'),
    'Spaghetti al pomodoro', pg_temp.var('bella-casa', 'Spaghetti al pomodoro', 'Full'), '[]', 1, 1900,
    1900, null, 2),
  (pg_temp.sid('order:1'), pg_temp.sid('bella-casa'), pg_temp.sid('item:bella-casa:Cappuccino'), 'Cappuccino',
    null, jsonb_build_array(pg_temp.mod('bella-casa', 'Milk', 'Oat milk')), 1, 575, 575, null, 3),
  (pg_temp.sid('order:2'), pg_temp.sid('bella-casa'), pg_temp.sid('item:bella-casa:Bistecca'), 'Bistecca',
    null, jsonb_build_array(pg_temp.mod('bella-casa', 'How would you like it cooked?', 'Medium rare')),
    1, 3900, 3900, null, 1);

update public.orders set status = 'accepted' where id = pg_temp.sid('order:2');
update public.orders set status = 'preparing' where id = pg_temp.sid('order:2');

insert into public.ratings (restaurant_id, guest_id, stars, comment, clicked_public_review) values
  (pg_temp.sid('bella-casa'), pg_temp.sid('guest:marco'), 5, 'Best lasagna in the city.', true);
