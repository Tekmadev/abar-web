import { t } from '@tekmadev/abar-shared/copy';

import type { AppBannerText } from '@/components/welcome/app-banner';
import type { AppSoonText } from '@/components/welcome/app-soon';

/** The "coming soon" sheet's words, read on the server. */
export function appSoonText(): AppSoonText {
  return { title: t('appSoon.title'), body: t('appSoon.body'), done: t('common.done') };
}

/** The same sheet for someone a host invited to a group order: what they can do today. */
export function groupAppSoonText(): AppSoonText {
  return { ...appSoonText(), body: t('groupLink.soon') };
}

/** The "Get the app" bar's words, read on the server. */
export function appBannerText(): AppBannerText {
  return {
    text: t('appBanner.text'),
    cta: t('appBanner.cta'),
    dismiss: t('appBanner.dismiss'),
    soon: appSoonText(),
  };
}
