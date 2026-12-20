import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantSetup } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';

import { Button } from '@/components/ui/button';
import { textButtonVariants } from '@/components/ui/text-button';
import { mediaUrl } from '@/lib/restaurants/labels';

import { PhonePreview } from './phone-preview';
import { SetupFrame } from './setup-frame';

/**
 * After the colors: what is done, as guests will see it. Adding the menu is the next step, and it
 * is not built yet (W3), so this says so instead of leading to an empty page.
 */
export function SetupNext({
  setup,
  hrefs,
}: {
  setup: RestaurantSetup;
  /** `change`: this restaurant's first step. */
  hrefs: { dashboard: string; change: string };
}) {
  return (
    <SetupFrame
      wide
      step="menu"
      title={tStaff('setup.next.title', { restaurant: setup.name })}
      exit={
        <Button asChild variant="secondary" size="sm">
          <a href={hrefs.dashboard}>{tStaff('setup.exit')}</a>
        </Button>
      }
    >
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10">
        <div className="flex max-w-md flex-col items-start gap-5">
          <p className="text-body text-pretty text-muted">{tStaff('setup.next.body')}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button asChild>
              <a href={hrefs.dashboard}>{tStaff('setup.next.dashboard')}</a>
            </Button>
            <a href={hrefs.change} className={textButtonVariants({ size: 'touch' })}>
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
