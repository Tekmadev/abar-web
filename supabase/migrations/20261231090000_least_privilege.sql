-- W10: only the direct writes the site and the app still make.
--
-- W1 gave the people who run a restaurant the right to write to most of its tables directly, with
-- row level security deciding which rows. Since then the menu (W3), the codes, the gift and the
-- opening (W9), the staff (W7) and the settings (W9) have functions of their own, which check
-- more than a policy can, and keep the audit log. The direct way around them goes: with it, a
-- manager's session could bring a signed-out tablet back, delete the record behind a printed
-- code, or make anyone an owner's equal, and nothing would say so.
--
-- What stays, because something uses it:
-- * restaurants: the details, hours, logo and theme that setup and the settings save;
-- * menus, menu_sections, menu_items: renaming and deleting in a draft, and a dish's photo
--   (guard_live_menu keeps the live menu out of reach);
-- * availability_windows: adding and changing when a part of the menu is served;
-- * guests, push_tokens, recent_restaurants: a guest's own things.

-- ---------------------------------------------------------------------------------------------
-- Nothing direct any more
-- ---------------------------------------------------------------------------------------------

revoke insert, update, delete on
  public.automations, public.devices, public.dining_tables, public.item_tags,
  public.item_variants, public.offers, public.printers, public.qr_codes,
  public.restaurant_members, public.staff
from authenticated;

drop policy "members add automations" on public.automations;
drop policy "members update automations" on public.automations;
drop policy "members update devices" on public.devices;
drop policy "members add tables" on public.dining_tables;
drop policy "members update tables" on public.dining_tables;
drop policy "members delete tables" on public.dining_tables;
drop policy "members add item tags" on public.item_tags;
drop policy "members update item tags" on public.item_tags;
drop policy "members delete item tags" on public.item_tags;
drop policy "members add item variants" on public.item_variants;
drop policy "members update item variants" on public.item_variants;
drop policy "members delete item variants" on public.item_variants;
drop policy "members add offers" on public.offers;
drop policy "members update offers" on public.offers;
drop policy "members delete offers" on public.offers;
drop policy "members rename printers" on public.printers;
drop policy "members add QR codes" on public.qr_codes;
drop policy "members update QR codes" on public.qr_codes;
drop policy "members delete QR codes" on public.qr_codes;
drop policy "owners add members" on public.restaurant_members;
drop policy "owners change roles" on public.restaurant_members;
drop policy "owners remove members" on public.restaurant_members;
drop policy "members update staff" on public.staff;

-- ---------------------------------------------------------------------------------------------
-- Only what is used
-- ---------------------------------------------------------------------------------------------

-- How guests order, its link and everything in `settings` have functions (save_ordering), or no
-- page yet.
revoke update (
  address_line2, country, external_order_url, ordering_mode, pos_provider, settings
) on public.restaurants from authenticated;

revoke insert, update on public.menus from authenticated;
grant update (name) on public.menus to authenticated;
drop policy "members create draft menus" on public.menus;

revoke insert, update on public.menu_sections from authenticated;
drop policy "members add menu sections" on public.menu_sections;
drop policy "members update menu sections" on public.menu_sections;

revoke insert, update on public.menu_items from authenticated;
grant update (photo_path) on public.menu_items to authenticated;
drop policy "members add menu items" on public.menu_items;

revoke delete on public.availability_windows from authenticated;
drop policy "members delete availability windows" on public.availability_windows;
