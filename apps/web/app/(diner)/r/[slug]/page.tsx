import { t } from '@tekmadev/abar-shared/copy';
import { DEMO_THEME_IDS, type DemoThemeId, demoThemes } from '@tekmadev/abar-shared/theme';
import { Gift } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { ThemeScope } from '@/components/theme/theme-scope';
import { Card } from '@/components/ui/card';
import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';
import { isValidSlug, slugToName } from '@/lib/slug';

function isDemoTheme(slug: string): slug is DemoThemeId {
  return (DEMO_THEME_IDS as readonly string[]).includes(slug);
}

/** Placeholder for the diner QR flow (A1 to A10), built in W4 and W5. */
export default function RestaurantPage({ params }: PageProps<'/r/[slug]'>) {
  return (
    <Suspense fallback={<RestaurantSkeleton />}>
      <Restaurant params={params} />
    </Suspense>
  );
}

async function Restaurant({ params }: Pick<PageProps<'/r/[slug]'>, 'params'>) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();

  const themeId: DemoThemeId = isDemoTheme(slug) ? slug : 'abar';
  const name = isDemoTheme(slug) && slug !== 'abar' ? demoThemes[slug].name : slugToName(slug);

  return (
    <ThemeScope themeId={themeId} className="min-h-dvh bg-bg">
      <header className="flex h-16 items-center gap-2.5 bg-header-bg px-screen text-on-header">
        <span
          aria-hidden="true"
          className="flex size-8 items-center justify-center rounded-logo bg-surface font-heading text-h3 text-ink"
        >
          {name.charAt(0)}
        </span>
        <span className="font-heading text-h3">{name}</span>
      </header>
      <main id="main" className="mx-auto flex max-w-phone flex-col gap-5 px-screen py-6">
        <h1 className="font-heading text-h1 text-ink">
          {t('areas.diner.title', { restaurant: name })}
        </h1>
        <Card className="flex items-center gap-3 bg-reward-soft ring-0">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-thumb bg-reward text-on-reward"
          >
            <Gift className="size-5" />
          </span>
          <p className="text-small text-ink">{t('areas.diner.comingSoon')}</p>
        </Card>
        <p className="text-small text-muted">{t('brand.poweredBy')}</p>
      </main>
    </ThemeScope>
  );
}

function RestaurantSkeleton() {
  return (
    <SkeletonGroup className="min-h-dvh bg-bg">
      <Skeleton className="h-16 w-full rounded-none" />
      <div className="mx-auto flex max-w-phone flex-col gap-5 px-screen py-6">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-16 w-full rounded-card" />
        <SkeletonText lines={2} />
      </div>
    </SkeletonGroup>
  );
}
