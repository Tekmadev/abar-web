import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { PageColors, ThemeColors } from '@tekmadev/abar-shared/theme';
import { Gift, Plus, Search } from 'lucide-react';

import { PhotoTile } from '@/components/diner/parts';
import { ThemeScope } from '@/components/theme/theme-scope';
import { formatMoney } from '@/lib/restaurants/labels';

const DISHES = [
  ['first', 1800],
  ['second', 900],
  ['third', 1400],
] as const;

export interface PhonePreviewProps {
  restaurant: { name: string; subtitle: string; logo: string | null };
  theme: ThemeColors;
  page: PageColors | null;
}

/**
 * The restaurant's page on a guest's phone, in the colors being chosen. A picture, not a page:
 * its dishes are made up, nothing in it can be pressed, and screen readers get one sentence.
 * Drawn with the page's own tokens (`ThemeScope`), so it shows what guests get.
 */
export function PhonePreview({ restaurant, theme, page }: PhonePreviewProps) {
  return (
    <div
      role="img"
      aria-label={tStaff('setup.brand.previewAlt', { restaurant: restaurant.name })}
      className="w-full max-w-72 rounded-sheet bg-ink p-2"
    >
      <div aria-hidden="true" className="overflow-hidden rounded-card">
        <ThemeScope theme={theme} page={page} className="flex flex-col bg-bg">
          <div className="flex flex-col gap-3 bg-header-bg px-4 pt-5 pb-4 text-on-header">
            <div className="flex items-center gap-3">
              {restaurant.logo === null ? (
                <span className="flex size-11 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h2 text-ink">
                  {restaurant.name.charAt(0)}
                </span>
              ) : (
                <PhotoTile src={restaurant.logo} className="size-11 rounded-logo bg-surface" />
              )}
              <div className="flex min-w-0 flex-col">
                <p className="font-heading text-h3 wrap-anywhere">{restaurant.name}</p>
                {restaurant.subtitle === '' ? null : (
                  <p className="text-caption text-pretty wrap-anywhere">{restaurant.subtitle}</p>
                )}
              </div>
            </div>
            <p className="flex h-touch items-center gap-2 rounded-pill bg-surface px-4 text-small text-muted">
              <Search className="size-4 shrink-0" />
              {tStaff('setup.brand.sample.search')}
            </p>
          </div>
          <div className="flex flex-col px-4 pt-4 pb-4">
            <div className="flex items-center gap-3 rounded-card bg-primary-soft px-4 py-3 text-ink">
              <Gift className="size-5 shrink-0 text-primary" />
              <div className="flex min-w-0 flex-col">
                <p className="text-small font-semibold">
                  {tStaff('setup.brand.sample.rewardTitle')}
                </p>
                <p className="text-caption text-muted">{tStaff('setup.brand.sample.rewardBody')}</p>
              </div>
            </div>
            <ul className="divide-y divide-line py-1">
              {DISHES.map(([dish, cents]) => (
                <li key={dish} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-col">
                    <p className="truncate font-heading text-h3">
                      {tStaff(`setup.brand.sample.dishes.${dish}`)}
                    </p>
                    <p className="text-small tabular-nums">{formatMoney(cents, 'CAD', true)}</p>
                  </div>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-success text-on-success">
                    <Plus className="size-4" />
                  </span>
                </li>
              ))}
            </ul>
            <p className="flex h-touch items-center justify-between rounded-pill bg-primary px-5 text-small font-semibold text-on-primary">
              {tStaff('setup.brand.sample.viewOrder')}
              <span className="tabular-nums">{formatMoney(2700, 'CAD', true)}</span>
            </p>
          </div>
        </ThemeScope>
      </div>
    </div>
  );
}
