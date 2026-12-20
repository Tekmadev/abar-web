import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantOpening, RestaurantSetup } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';

import { Button } from '@/components/ui/button';
import { textButtonVariants } from '@/components/ui/text-button';
import { stepsLeft } from '@/lib/dashboard/setup-flow';
import { mediaUrl } from '@/lib/restaurants/labels';

import { PhonePreview } from './phone-preview';
import { SetupFrame } from './setup-frame';

/**
 * Step 3 (C1): the menu, which is made on the pages of its own. Says where it stands, and goes on
 * to the gift. `opening` is null when it could not be read: then the menu is the last step.
 */
export function SetupNext({
  setup,
  opening,
  hrefs,
}: {
  setup: RestaurantSetup;
  opening: RestaurantOpening | null;
  /** `menu`: its menus; `change`: this restaurant's first step; `offer`: the next one. */
  hrefs: { dashboard: string; menu: string; change: string; offer: string };
}) {
  const state =
    opening === null || (opening.needs.includes('menu') && !opening.has_draft_menu)
      ? 'none'
      : opening.needs.includes('menu')
        ? 'draft'
        : 'done';
  const words = {
    none: {
      title: tStaff('setup.next.title', { restaurant: setup.name }),
      body: tStaff('setup.next.body'),
    },
    draft: { title: tStaff('setup.next.draftTitle'), body: tStaff('setup.next.draftBody') },
    done: { title: tStaff('setup.next.doneTitle'), body: tStaff('setup.next.doneBody') },
  }[state];
  const link = textButtonVariants({ size: 'touch' });
  return (
    <SetupFrame
      wide
      step="menu"
      later={opening === null ? [] : stepsLeft(setup, opening)}
      title={words.title}
      exit={
        <Button asChild variant="secondary" size="sm">
          <a href={hrefs.dashboard}>{tStaff('setup.exit')}</a>
        </Button>
      }
    >
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10">
        <div className="flex max-w-md flex-col items-start gap-5">
          <p className="text-body text-pretty text-muted">{words.body}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button asChild>
              {state === 'done' ? (
                <a href={hrefs.offer}>{tStaff('setup.continue')}</a>
              ) : (
                <a href={hrefs.menu}>
                  {tStaff(state === 'draft' ? 'setup.next.draftMenu' : 'setup.next.menu')}
                </a>
              )}
            </Button>
            {state === 'done' ? (
              <a href={hrefs.menu} className={link}>
                {tStaff('setup.next.changeMenu')}
              </a>
            ) : opening === null ? null : (
              <a href={hrefs.offer} className={link}>
                {tStaff('setup.next.later')}
              </a>
            )}
            <a href={hrefs.change} className={link}>
              {tStaff('setup.next.change')}
            </a>
          </div>
        </div>
        <div className="flex justify-center lg:w-72">
          <PhonePreview
            restaurant={{
              name: setup.name,
              subtitle: [setup.cuisine, setup.city].filter(Boolean).join(' · '),
              logo: mediaUrl(setup.logo_path, 'logo'),
            }}
            theme={setup.theme?.colors ?? defaultTheme}
            page={setup.page_theme}
          />
        </div>
      </div>
    </SetupFrame>
  );
}
