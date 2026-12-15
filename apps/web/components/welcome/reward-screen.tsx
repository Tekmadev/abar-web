import { defaultTheme } from '@tekmadev/abar-shared/theme';

import { ThemeScope } from '@/components/theme/theme-scope';
import { appBannerText } from '@/lib/welcome/text';

import { AppBanner } from './app-banner';
import { RewardView, type RewardViewProps } from './reward-view';

/**
 * A3, the whole page: the reward in its restaurant's colors, under the "Get the app" bar.
 * `/rewards/<id>` shows it, and so does `/dev/reward` for the speed checks.
 */
export function RewardScreen({
  bannerHidden,
  ...view
}: RewardViewProps & { bannerHidden: boolean }) {
  const { reward } = view;
  return (
    <ThemeScope
      theme={reward.theme?.colors ?? defaultTheme}
      page={reward.page_theme}
      className="min-h-dvh bg-bg"
    >
      {bannerHidden ? null : <AppBanner text={appBannerText()} />}
      <RewardView {...view} />
    </ThemeScope>
  );
}
