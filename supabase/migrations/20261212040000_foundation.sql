-- W1 foundation: the private helper schema, enums, and the trigger and code helpers every
-- later migration uses. See docs/DATA_MODEL.md.
--
-- Security model (build plan section 6 and 7.7):
-- * Every table has row level security on, default deny.
-- * Tables in public are closed to anon and authenticated by default; each migration grants
--   only the table and column privileges a policy needs.
-- * Postgres lets PUBLIC execute every new function, so each function revokes that and grants
--   execute to exactly the roles that call it. supabase/tests/database checks both lists.
-- * Helpers live in the private schema, which the Data API does not expose.

-- ---------------------------------------------------------------------------------------------
-- Closed by default
-- ---------------------------------------------------------------------------------------------

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

create schema private;
revoke all on schema private from public;
-- Policies call private helpers as the signed-in role, so those roles need usage on the schema.
grant usage on schema private to anon, authenticated, service_role;
alter default privileges in schema private revoke all on functions from public;

-- ---------------------------------------------------------------------------------------------
-- Enums (generated into packages/shared/src/db/database.types.ts)
-- ---------------------------------------------------------------------------------------------

create type public.restaurant_status as enum ('draft', 'live', 'paused');
create type public.member_role as enum ('owner', 'manager');
create type public.ordering_mode as enum ('abar_screen', 'abar_screen_printer', 'loyalty_only');
create type public.pos_provider as enum (
  'square', 'toast', 'clover', 'lightspeed', 'touchbistro', 'moneris', 'other', 'none'
);
create type public.qr_kind as enum ('table', 'counter', 'flyer');

create type public.menu_status as enum ('draft', 'published', 'archived');
create type public.tag_kind as enum ('allergen', 'diet', 'other');
create type public.tag_status as enum ('contains', 'may_contain', 'free_of', 'ask_staff');
create type public.tag_source as enum ('ai', 'owner');
create type public.import_status as enum ('queued', 'processing', 'needs_review', 'done', 'failed');

create type public.consent_channel as enum ('sms', 'push', 'email');
create type public.consent_source as enum (
  'web_claim', 'app_claim', 'web_settings', 'app_settings', 'sms_stop', 'sms_start', 'admin'
);
create type public.offer_kind as enum ('welcome', 'birthday', 'winback', 'referral', 'custom');
create type public.reward_status as enum ('active', 'redeemed', 'expired', 'void');
create type public.redemption_result as enum (
  'redeemed', 'not_found', 'expired', 'already_redeemed', 'void', 'not_valid_now',
  'invalid_pin', 'rate_limited'
);
create type public.points_reason as enum ('visit', 'order', 'redeem', 'adjustment', 'referral');
create type public.referral_status as enum ('pending', 'qualified', 'rewarded', 'void');

create type public.order_status as enum (
  'new', 'accepted', 'preparing', 'ready', 'served', 'cancelled'
);
create type public.order_channel as enum ('web', 'app');
create type public.printer_provider as enum ('star_cloudprnt', 'epson_sdp');
create type public.printer_status as enum ('pending', 'online', 'offline', 'error');
create type public.print_job_status as enum ('queued', 'printing', 'done', 'failed');

create type public.push_platform as enum ('ios', 'android');
create type public.automation_kind as enum (
  'welcome', 'expiry_reminder', 'birthday', 'winback', 'referral', 'rating_request'
);
create type public.message_route as enum ('push_then_sms', 'push_only', 'sms_only');
create type public.message_channel as enum ('push', 'sms');
create type public.message_status as enum (
  'scheduled', 'sending', 'sent', 'delivered', 'failed', 'suppressed'
);
create type public.suppression_reason as enum (
  'no_consent', 'quiet_hours', 'frequency_cap', 'stopped'
);
create type public.chat_role as enum ('user', 'assistant');
create type public.chat_topic as enum ('general', 'dietary', 'recommendation', 'off_topic');

-- ---------------------------------------------------------------------------------------------
-- Trigger helpers
-- ---------------------------------------------------------------------------------------------

-- Keeps updated_at honest on every table that has one.
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Append-only tables (consents, points_ledger, audit_log, redemption_attempts, order_events)
-- refuse updates and deletes from everyone, the service role included. A documented admin
-- function may set abar.allow_append_only_change to 'on' for its own transaction.
create function private.prevent_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('abar.allow_append_only_change', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception '% is append-only', tg_table_name
    using errcode = '42501', hint = 'Insert a new row instead.';
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Codes
-- ---------------------------------------------------------------------------------------------

-- Crockford base32 without the characters people confuse: no 0, O, 1, I, L or U (section 7.6).
-- The same alphabet is REWARD_CODE_ALPHABET in packages/shared/src/rules/codes.ts.
create function private.code_alphabet()
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select '23456789ABCDEFGHJKMNPQRSTVWXYZ' $$;

-- A random code from a cryptographic source. Rejection sampling keeps every character equally
-- likely (256 is not a multiple of 30, so bytes 240 to 255 are skipped).
create function private.random_code(p_length int)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := private.code_alphabet();
  size constant int := length(alphabet);
  limit_byte constant int := 256 - (256 % size);
  result text := '';
  bytes bytea;
  b int;
  i int;
begin
  if p_length is null or p_length < 1 or p_length > 64 then
    raise exception 'code length must be between 1 and 64' using errcode = '22023';
  end if;
  while length(result) < p_length loop
    bytes := extensions.gen_random_bytes(p_length * 2);
    for i in 0 .. length(bytes) - 1 loop
      b := get_byte(bytes, i);
      if b < limit_byte and length(result) < p_length then
        result := result || substr(alphabet, (b % size) + 1, 1);
      end if;
    end loop;
  end loop;
  return result;
end;
$$;

revoke all on function private.set_updated_at() from public;
revoke all on function private.prevent_change() from public;
revoke all on function private.code_alphabet() from public;
revoke all on function private.random_code(int) from public;
