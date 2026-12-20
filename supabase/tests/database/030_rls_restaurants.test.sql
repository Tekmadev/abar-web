-- Writes to restaurants and the people and things that run them. Members change their restaurant's
-- details directly; everything else has a function (staff, screens, tables, codes), so even an
-- owner is refused the tables themselves. What the tables check holds for server code too.
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(43);

-- ---------------------------------------------------------------------------------------------
-- restaurants
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select is(
  tests.rows($$update public.restaurants set cuisine = 'Trattoria' where id = tests.uid('rest_a')$$),
  1, 'owner A updates restaurant A'
);
select is(
  tests.rows($$update public.restaurants set cuisine = 'Taken over' where id = tests.uid('rest_b')$$),
  0, 'owner A cannot update restaurant B'
);
select throws_ok(
  $$update public.restaurants set status = 'paused' where id = tests.uid('rest_a')$$,
  '42501', null, 'owner A cannot change the status column directly'
);
select throws_ok(
  $$insert into public.restaurants (slug, name) values ('sneaky', 'Sneaky')$$,
  '42501', null, 'restaurants are not created by direct insert'
);
select throws_ok(
  $$delete from public.restaurants where id = tests.uid('rest_a')$$,
  '42501', null, 'restaurants are not deleted by clients'
);
select throws_ok(
  $$update public.restaurants set slug = 'Not A Slug' where id = tests.uid('rest_a')$$,
  '42501', null, 'the slug is not editable by clients'
);
select throws_ok(
  $$update public.restaurants set ordering_mode = 'loyalty_only' where id = tests.uid('rest_a')$$,
  '42501', null, 'how guests order is set by save_ordering, which keeps the audit log'
);
select throws_ok(
  $$update public.restaurants set external_order_url = 'https://example.test' where id = tests.uid('rest_a')$$,
  '42501', null, 'the link to order elsewhere is set by save_ordering too'
);
select throws_ok(
  $$update public.restaurants set settings = '{"centsPerPoint": 0}' where id = tests.uid('rest_a')$$,
  '42501', null, 'the settings behind the rules are not editable by clients'
);

select tests.authenticate_as('manager_a');
select is(
  tests.rows($$update public.restaurants set city = 'Toronto' where id = tests.uid('rest_a')$$),
  1, 'manager A updates restaurant A'
);

select tests.authenticate_as('guest_g');
select is(
  tests.rows($$update public.restaurants set name = 'Mine now' where id = tests.uid('rest_a')$$),
  0, 'a guest cannot update a restaurant'
);

select tests.as_anon();
select throws_ok(
  $$update public.restaurants set name = 'Mine now' where id = tests.uid('rest_a')$$,
  '42501', null, 'anon cannot update a restaurant'
);

-- ---------------------------------------------------------------------------------------------
-- restaurant_members
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_a'), tests.uid('stranger'), 'manager')$$,
  '42501', null, 'owner A cannot add a member directly'
);
select throws_ok(
  $$update public.restaurant_members set role = 'owner'
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('manager_a')$$,
  '42501', null, 'owner A cannot change a role directly'
);
select throws_ok(
  $$delete from public.restaurant_members
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('manager_a')$$,
  '42501', null, 'owner A cannot remove a member directly'
);

select tests.as_service();
select lives_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_a'), tests.uid('stranger'), 'manager')$$,
  'server code adds a manager'
);
select is(
  tests.rows($$update public.restaurant_members set role = 'owner'
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('stranger')$$),
  1, 'server code promotes a member'
);
select is(
  tests.rows($$delete from public.restaurant_members
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('stranger')$$),
  1, 'a co-owner goes while another owner remains'
);
select throws_ok(
  $$delete from public.restaurant_members
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('owner_a')$$,
  '23514', 'A restaurant needs at least one owner', 'the last owner cannot leave'
);
select throws_ok(
  $$update public.restaurant_members set role = 'manager'
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('owner_a')$$,
  '23514', 'A restaurant needs at least one owner', 'the last owner cannot step down'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_b'), tests.uid('owner_a'), 'owner')$$,
  '42501', null, 'owner A cannot join restaurant B'
);

select tests.authenticate_as('manager_a');
select throws_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_a'), tests.uid('stranger'), 'owner')$$,
  '42501', null, 'a manager cannot add members'
);
select throws_ok(
  $$update public.restaurant_members set role = 'owner' where user_id = tests.uid('manager_a')$$,
  '42501', null, 'a manager cannot promote themselves'
);

select tests.authenticate_as('stranger');
select throws_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_a'), tests.uid('stranger'), 'owner')$$,
  '42501', null, 'a stranger cannot make themselves an owner'
);

-- ---------------------------------------------------------------------------------------------
-- staff and devices
-- ---------------------------------------------------------------------------------------------

select tests.authenticate_as('owner_a');
select throws_ok(
  $$select pin_hash from public.staff$$,
  '42501', null, 'owners cannot read staff PIN hashes'
);
select throws_ok(
  $$update public.staff set active = false where id = tests.uid('staff_a')$$,
  '42501', null, 'staff are removed through the staff function, which keeps the audit log'
);
select throws_ok(
  $$update public.staff set active = false where id = tests.uid('staff_b')$$,
  '42501', null, 'owner A cannot deactivate restaurant B''s staff'
);
select throws_ok(
  $$insert into public.staff (restaurant_id, display_name) values (tests.uid('rest_a'), 'New')$$,
  '42501', null, 'staff are added through the staff function (with a PIN), not direct insert'
);
select throws_ok(
  $$select device_token_hash from public.devices$$,
  '42501', null, 'owners cannot read device token hashes'
);
select throws_ok(
  $$update public.devices set revoked_at = null where id = tests.uid('device_a')$$,
  '42501', null, 'a screen that was signed out cannot be brought back'
);
select throws_ok(
  $$update public.devices set revoked_at = now() where id = tests.uid('device_b')$$,
  '42501', null, 'owner A cannot revoke restaurant B''s device'
);

-- ---------------------------------------------------------------------------------------------
-- dining_tables and qr_codes
-- ---------------------------------------------------------------------------------------------

select throws_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_a'), 'Patio 3')$$,
  '42501', null, 'tables are added with their codes through add_tables'
);
select throws_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_b'), 'Patio 3')$$,
  '42501', null, 'owner A cannot add a table to restaurant B'
);
select throws_ok(
  $$delete from public.dining_tables where id = tests.uid('table_b')$$,
  '42501', null, 'owner A cannot delete restaurant B''s table'
);
select throws_ok(
  $$delete from public.qr_codes where id = tests.uid('qr_a')$$,
  '42501', null, 'owner A cannot delete the record behind a printed code'
);
select throws_ok(
  $$insert into public.qr_codes (restaurant_id, kind) values (tests.uid('rest_a'), 'counter')$$,
  '42501', null, 'codes are made through add_tables and add_counter_code'
);

select tests.as_service();
select lives_ok(
  $$insert into public.qr_codes (restaurant_id, kind) values (tests.uid('rest_a'), 'counter')$$,
  'server code adds a counter QR code with a generated code'
);
select ok(
  (select code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$' from public.qr_codes
   where restaurant_id = tests.uid('rest_a') and kind = 'counter'),
  'the generated QR code uses the unambiguous alphabet'
);
select throws_ok(
  $$insert into public.qr_codes (restaurant_id, table_id, kind)
    values (tests.uid('rest_a'), tests.uid('table_b'), 'table')$$,
  '23503', null, 'a QR code cannot point at another restaurant''s table'
);

select tests.authenticate_as('owner_a');
select throws_ok(
  $$update public.qr_codes set scan_count = 1000 where id = tests.uid('qr_a')$$,
  '42501', null, 'scan counts are not editable by clients'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_a'), 'Mine')$$,
  '42501', null, 'a guest cannot add tables'
);
select throws_ok(
  $$update public.qr_codes set kind = 'flyer', table_id = null where id = tests.uid('qr_a')$$,
  '42501', null, 'a guest cannot change QR codes'
);

select tests.as_anon();
select throws_ok(
  $$select * from public.qr_codes$$,
  '42501', null, 'anon cannot list QR codes'
);

select tests.as_postgres();

select * from finish();
rollback;
