import { promoConsentText } from '@tekmadev/abar-shared/consent-wordings';
import { t } from '@tekmadev/abar-shared/copy';

import type { AppBannerText } from '@/components/welcome/app-banner';
import type { AppSoonText } from '@/components/welcome/app-soon';
import { type TextPart, withLinks } from '@/lib/linked-text';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

/** The "coming soon" sheet's words, read on the server. */
export function appSoonText(): AppSoonText {
  return { title: t('appSoon.title'), body: t('appSoon.body'), done: t('common.done') };
}

/** The same sheet for someone a host invited to a group order: what they can do today. */
export function groupAppSoonText(): AppSoonText {
  return { ...appSoonText(), body: t('groupLink.soon') };
}

/** What the sign-up's two boxes say: the terms with their links, and the restaurant's offers. */
export function signUpBoxes(restaurantName: string): { termsParts: TextPart[]; promoText: string } {
  return {
    termsParts: withLinks((marks) => t('welcome.acceptTerms.label', marks), {
      terms: { text: t('welcome.acceptTerms.terms'), href: TERMS_PATH },
      privacy: { text: t('welcome.acceptTerms.privacy'), href: PRIVACY_PATH },
    }),
    promoText: promoConsentText(restaurantName),
  };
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
