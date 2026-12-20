import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { Uuid } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { FileQuestionMark } from 'lucide-react';

import { RestaurantView } from '@/components/diner/restaurant-view';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { getMenuImport, getRecentImport } from '@/lib/dashboard/import-api';
import {
  getDraftMenu,
  getManagedMenus,
  getMenuPreview,
  getPreviewProfile,
  getRestaurantLocale,
  getServingWindows,
} from '@/lib/dashboard/menu-api';
import { menuImportConfig } from '@/lib/menu-import/config';

import { DashboardArea, type DashboardSearchParams, type MenuLinks } from './dashboard-area';
import { MenuEditor } from './menu-editor';
import { MenuImportPage } from './menu-import-page';
import { MenusPage } from './menus-page';

/** C2: the restaurant's menus, or signing in to the page. */
export async function MenusArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  const { published } = await searchParams;
  const canImport = menuImportConfig() !== undefined;
  return (
    <DashboardArea
      current="menu"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [menus, locale, lastImport] = await Promise.all([
          getManagedMenus(accessToken, restaurantId),
          getRestaurantLocale(accessToken, restaurantId),
          canImport ? getRecentImport(accessToken, restaurantId) : null,
        ]);
        return { menus, locale, lastImport };
      }}
      render={({ restaurant, page, menus: links, setup }) => (
        <MenusPage
          key={restaurant.id}
          restaurant={restaurant}
          menus={page.menus}
          timeZone={page.locale.timezone}
          links={links}
          published={typeof published === 'string' ? published : null}
          canImport={canImport}
          lastImport={page.lastImport}
          setup={setup}
        />
      )}
    />
  );
}

const isUuid = (text: string) => Uuid.safeParse(text).success;

/** C2: bringing in a menu from files. The import being read is in the address (`?import=`). */
export async function MenuImportArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  const { import: importId } = await searchParams;
  return (
    <DashboardArea
      current="menu"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const found =
          typeof importId === 'string' && isUuid(importId)
            ? await getMenuImport(accessToken, importId)
            : null;
        // Someone who runs two restaurants follows each one's imports under its own name.
        return found?.restaurant_id === restaurantId ? found : null;
      }}
      render={({ restaurant, page: found, menus: links }) =>
        // Off, or not set up here: an old address still shows what became of an import.
        menuImportConfig() === undefined && found === null ? (
          <EmptyState
            headingLevel="h1"
            icon={<FileQuestionMark />}
            title={tStaff('menuImport.off.title')}
            body={tStaff('menuImport.off.body')}
            action={
              <Button asChild>
                <a href={`${links.list}${links.query}`}>{tStaff('menuImport.done.menusLink')}</a>
              </Button>
            }
          />
        ) : (
          <MenuImportPage
            key={`${restaurant.id}-${found?.id ?? 'new'}`}
            restaurant={restaurant}
            links={links}
            initial={found}
          />
        )
      }
    />
  );
}

export interface MenuAreaProps {
  params: Promise<{ menu: string }>;
  searchParams: DashboardSearchParams;
}

/** C2: one menu's draft, to edit. */
export async function MenuEditorArea({ params, searchParams }: MenuAreaProps) {
  const { menu } = await params;
  return (
    <DashboardArea
      current="menu"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [draft, menus, windows, locale] = await Promise.all([
          isUuid(menu) ? getDraftMenu(accessToken, menu) : null,
          getManagedMenus(accessToken, restaurantId),
          getServingWindows(accessToken, restaurantId),
          getRestaurantLocale(accessToken, restaurantId),
        ]);
        const importId = draft?.import_id ?? null;
        const toCheck = draft?.sections.some(({ items }) =>
          items.some((dish) => dish.needs_review),
        );
        const source =
          importId !== null && toCheck === true ? await getMenuImport(accessToken, importId) : null;
        return {
          // Someone who runs two restaurants edits each one's menus under its own name.
          draft: draft?.restaurant_id === restaurantId ? draft : null,
          importNotes: source?.notes ?? [],
          publishedAt: menus.find((each) => each.draft_menu_id === menu)?.published_at ?? null,
          windows,
          locale,
        };
      }}
      render={({ restaurant, page: { draft, ...page }, menus: links }) =>
        draft === null ? (
          <MenuGone links={links} />
        ) : (
          <MenuEditor
            key={draft.id}
            restaurant={restaurant}
            draft={draft}
            windows={page.windows}
            currency={page.locale.currency}
            timeZone={page.locale.timezone}
            publishedAt={page.publishedAt}
            importNotes={page.importNotes}
            renderedAt={new Date().toISOString()}
            links={links}
          />
        )
      }
    />
  );
}

/** The draft was published, thrown away or deleted since this address was opened. */
function MenuGone({ links }: { links: MenuLinks }) {
  return (
    <EmptyState
      headingLevel="h1"
      icon={<FileQuestionMark />}
      title={tStaff('menuPage.editor.gone.title')}
      body={tStaff('menuPage.editor.gone.body')}
      action={
        <Button asChild>
          <a href={`${links.list}${links.query}`}>{tStaff('menuPage.editor.gone.action')}</a>
        </Button>
      }
    />
  );
}

/**
 * "Preview as guest": a menu, published or not, on the restaurant's own page. It is the page guests
 * get (`RestaurantView`) with another menu in it, so it cannot drift from the real one.
 */
export async function MenuPreviewArea({ params, searchParams }: MenuAreaProps) {
  const { menu } = await params;
  return (
    <DashboardArea
      bare
      current="menu"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [preview, profile, menus] = await Promise.all([
          isUuid(menu) ? getMenuPreview(accessToken, menu) : null,
          getPreviewProfile(accessToken, restaurantId),
          getManagedMenus(accessToken, restaurantId),
        ]);
        const mine = menus.find((each) => [each.live_menu_id, each.draft_menu_id].includes(menu));
        return { preview, profile, mine };
      }}
      render={({ page: { preview, profile, mine }, menus: links }) => {
        if (preview === null || mine === undefined) {
          return (
            <main id="main" className="flex min-h-dvh items-center justify-center bg-bg">
              <MenuGone links={links} />
            </main>
          );
        }
        const live = mine.live_menu_id === menu;
        return (
          <>
            <ThemeScope
              theme={profile.theme?.colors ?? defaultTheme}
              page={profile.page_theme}
              className="min-h-dvh bg-bg"
            >
              <RestaurantView
                preview
                profile={profile}
                menu={preview}
                renderedAt={new Date().toISOString()}
                table={null}
              />
            </ThemeScope>
            {/* At the foot of the screen: the page's own section chips stick to the top. */}
            <aside
              aria-label={tStaff('menuPage.preview.title', { menu: mine.name })}
              className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface"
            >
              <div className="mx-auto flex w-full max-w-phone items-center gap-4 px-screen py-3">
                <p className="min-w-0 flex-1 text-small text-ink">
                  {tStaff(live ? 'menuPage.preview.bodyLive' : 'menuPage.preview.body')}
                </p>
                <Button asChild variant="secondary" size="sm">
                  <a
                    href={
                      live ? `${links.list}${links.query}` : `${links.list}/${menu}${links.query}`
                    }
                  >
                    {tStaff('menuPage.preview.back')}
                  </a>
                </Button>
              </div>
            </aside>
          </>
        );
      }}
    />
  );
}
