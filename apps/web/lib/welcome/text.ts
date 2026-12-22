import { t } from '@tekmadev/abar-shared/copy';

import type { AppBannerText } from '@/components/welcome/app-banner';
import type { AppSoonText } from '@/components/welcome/app-soon';
import type { EmailAskText } from '@/components/welcome/email-ask';

/** The "coming soon" sheet's words, read on the server. */
export function appSoonText(): AppSoonText {
  return { title: t('appSoon.title'), body: t('appSoon.body'), done: t('common.done') };
}

/** The same sheet for someone a host invited to a group order: what they can do today. */
export function groupAppSoonText(): AppSoonText {
  return { ...appSoonText(), body: t('groupLink.soon') };
}

/** The words of the email form on a new gift's page, read on the server. */
export function emailAskText(): EmailAskText {
  return {
    label: t('reward.email.label'),
    hint: t('welcome.emailHint'),
    save: t('common.save'),
    saving: t('common.saving'),
    saved: t('reward.email.saved', { email: '{email}' }),
    invalid: t('welcome.emailInvalid'),
    failed: t('errors.generic'),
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
