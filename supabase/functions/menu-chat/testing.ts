/** The demo menus, for tests and evals. Fictional restaurants, the same as supabase/seed.sql. */
import menus from './evals/menus.json' with { type: 'json' };
import { buildMenuView, type Dish, type MenuView, type PublishedMenu } from './menu.ts';

export const demoMenus = menus as unknown as { slug: string; name: string; menu: PublishedMenu }[];

const views = new Map(demoMenus.map(({ slug, menu }) => [slug, buildMenuView(menu)]));

export function demoView(slug: string): MenuView {
  const view = views.get(slug);
  if (view === undefined) throw new Error(`No demo menu ${slug}`);
  return view;
}

export function demoDish(slug: string, name: string): Dish {
  const found = demoView(slug).dishes.find(({ item }) => item.name === name);
  if (found === undefined) throw new Error(`No dish ${name} at ${slug}`);
  return found;
}
