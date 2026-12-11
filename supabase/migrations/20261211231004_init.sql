-- Abar: first migration.
--
-- Intentionally empty. It gives the migration history a starting point so CI, the CLI link and
-- `supabase db push` all agree from day one. The schema arrives in phase W1 as new migrations.
--
-- Migrations are append-only once merged: fix a mistake with a new migration, never by editing
-- this file or any other merged one.
select 1;
