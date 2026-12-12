-- Writes to restaurants and the people and things that run them: the allowed case and the
-- denied cases (another restaurant's owner, a manager where only owners may, a guest, anon).
begin;

create extension if not exists pgtap with schema extensions;

\ir helpers.psql

select plan(35);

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
select lives_ok(
  $$insert into public.restaurant_members (restaurant_id, user_id, role)
    values (tests.uid('rest_a'), tests.uid('stranger'), 'manager')$$,
  'owner A adds a manager to restaurant A'
);
select is(
  tests.rows($$update public.restaurant_members set role = 'owner'
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('stranger')$$),
  1, 'owner A promotes a member'
);
select is(
  tests.rows($$delete from public.restaurant_members
    where restaurant_id = tests.uid('rest_a') and user_id = tests.uid('stranger')$$),
  1, 'owner A removes a co-owner while another owner remains'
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
select is(
  tests.rows($$update public.restaurant_members set role = 'owner'
    where user_id = tests.uid('manager_a')$$),
  0, 'a manager cannot promote themselves'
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
select is(
  tests.rows($$update public.staff set active = false where id = tests.uid('staff_a')$$),
  1, 'owner A deactivates their staff'
);
select is(
  tests.rows($$update public.staff set active = false where id = tests.uid('staff_b')$$),
  0, 'owner A cannot deactivate restaurant B''s staff'
);
select throws_ok(
  $$insert into public.staff (restaurant_id, display_name) values (tests.uid('rest_a'), 'New')$$,
  '42501', null, 'staff are added through the staff function (with a PIN), not direct insert'
);
select throws_ok(
  $$select device_token_hash from public.devices$$,
  '42501', null, 'owners cannot read device token hashes'
);
select is(
  tests.rows($$update public.devices set revoked_at = now() where id = tests.uid('device_a')$$),
  1, 'owner A revokes their Orders screen'
);
select is(
  tests.rows($$update public.devices set revoked_at = now() where id = tests.uid('device_b')$$),
  0, 'owner A cannot revoke restaurant B''s device'
);

-- ---------------------------------------------------------------------------------------------
-- dining_tables and qr_codes
-- ---------------------------------------------------------------------------------------------

select lives_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_a'), 'Patio 3')$$,
  'owner A adds a table'
);
select throws_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_b'), 'Patio 3')$$,
  '42501', null, 'owner A cannot add a table to restaurant B'
);
select is(
  tests.rows($$delete from public.dining_tables where id = tests.uid('table_b')$$),
  0, 'owner A cannot delete restaurant B''s table'
);
select lives_ok(
  $$insert into public.qr_codes (restaurant_id, kind) values (tests.uid('rest_a'), 'counter')$$,
  'owner A adds a counter QR code with a generated code'
);
select ok(
  (select code ~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$' from public.qr_codes
   where restaurant_id = tests.uid('rest_a') and kind = 'counter'),
  'the generated QR code uses the unambiguous alphabet'
);
select throws_ok(
  $$update public.qr_codes set scan_count = 1000 where id = tests.uid('qr_a')$$,
  '42501', null, 'scan counts are not editable by clients'
);
select throws_ok(
  $$insert into public.qr_codes (restaurant_id, table_id, kind)
    values (tests.uid('rest_a'), tests.uid('table_b'), 'table')$$,
  '23503', null, 'a QR code cannot point at another restaurant''s table'
);

select tests.authenticate_as('guest_g');
select throws_ok(
  $$insert into public.dining_tables (restaurant_id, label) values (tests.uid('rest_a'), 'Mine')$$,
  '42501', null, 'a guest cannot add tables'
);
select is(
  tests.rows($$update public.qr_codes set kind = 'flyer', table_id = null where id = tests.uid('qr_a')$$),
  0, 'a guest cannot change QR codes'
);

select tests.as_anon();
select throws_ok(
  $$select * from public.qr_codes$$,
  '42501', null, 'anon cannot list QR codes'
);

select tests.as_postgres();

select * from finish();
rollback;
